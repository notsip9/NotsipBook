import "../../backend/src/instrumentation";
import * as Sentry from "@sentry/node";
import { NotificationType, Prisma, PrismaClient } from "@prisma/client";
import { Worker } from "bullmq";
import { env } from "../../backend/src/lib/env";
import { processMediaObject } from "../../backend/src/lib/media-processing";
import { refreshCreatorRollup } from "../../backend/src/lib/creator-rollups";
import { queueNames, enqueueMediaProcessingJob, enqueueWalletOutboxJob } from "../../backend/src/lib/queues";
import { ensureRedisConnection, getRedisCommandClient, isRedisConfigured, closeRedisConnections } from "../../backend/src/lib/redis";
import { publishRealtimeRoomEvent } from "../../backend/src/lib/realtime-events";
import { materializeWalletTransferMessage } from "../../backend/src/lib/wallet-materializer";
import { notificationActorSelect } from "../../backend/src/lib/users";

const OUTBOX_PROCESSING_STALE_MS = 5 * 60 * 1000;

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

async function processNotificationJob(job: {
  data: {
    userId: string;
    actorId?: string | null;
    type: NotificationType;
    data?: Prisma.JsonValue;
  };
}) {
  const notification = await prisma.notification.create({
    data: {
      userId: job.data.userId,
      actorId: job.data.actorId ?? null,
      type: job.data.type,
      data: (job.data.data ?? {}) as Prisma.InputJsonValue,
    },
    include: {
      actor: {
        select: notificationActorSelect,
      },
    },
  });

  await publishRealtimeRoomEvent({
    room: `user:${job.data.userId}`,
    event: "notification_receive",
    payload: notification,
  });
}

async function processWalletOutboxJob(job: { data: { eventId: string } }) {
  const staleCutoff = new Date(Date.now() - OUTBOX_PROCESSING_STALE_MS);
  const claim = await prisma.appOutboxEvent.updateMany({
    where: {
      id: job.data.eventId,
      OR: [
        {
          status: {
            in: ["PENDING", "FAILED"],
          },
        },
        {
          status: "PROCESSING",
          updatedAt: {
            lt: staleCutoff,
          },
        },
      ],
    },
    data: {
      status: "PROCESSING",
      attempts: {
        increment: 1,
      },
      lastError: null,
    },
  });

  if (claim.count === 0) {
    return;
  }

  const event = await prisma.appOutboxEvent.findUnique({
    where: { id: job.data.eventId },
  });

  if (!event || event.status === "PROCESSED") {
    return;
  }

  try {
    if (event.eventType === "wallet.transfer.completed") {
      const payload =
        event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
          ? (event.payload as Record<string, unknown>)
          : {};
      const transferId = typeof payload.transferId === "string" ? payload.transferId : null;
      if (transferId) {
        await materializeWalletTransferMessage(prisma, transferId, null);
      }
    }

    await prisma.appOutboxEvent.update({
      where: { id: event.id },
      data: {
        status: "PROCESSED",
        processedAt: new Date(),
        lastError: null,
      },
    });
  } catch (error) {
    await prisma.appOutboxEvent.update({
      where: { id: event.id },
      data: {
        status: "FAILED",
        lastError: error instanceof Error ? error.message : "Unknown worker error",
      },
    });
    throw error;
  }
}

async function processMediaJob(job: { data: { mediaId: string } }) {
  const media = await processMediaObject(prisma, String(job.data.mediaId));
  if (!media) {
    return;
  }

  await publishRealtimeRoomEvent({
    room: `user:${media.ownerId}`,
    event: "media_processed",
    payload: {
      mediaId: media.id,
      purpose: media.purpose,
      publicUrl: media.publicUrl,
      thumbnailUrl: media.thumbnailUrl,
      streamingUrl: media.streamingUrl,
      processingStatus: media.processingStatus,
      processedAt: media.processedAt,
    },
  });
}

async function sweepPendingOutbox() {
  const staleCutoff = new Date(Date.now() - OUTBOX_PROCESSING_STALE_MS);
  const events = await prisma.appOutboxEvent.findMany({
    where: {
      OR: [
        {
          status: {
            in: ["PENDING", "FAILED"],
          },
          availableAt: {
            lte: new Date(),
          },
        },
        {
          status: "PROCESSING",
          updatedAt: {
            lt: staleCutoff,
          },
        },
      ],
    },
    orderBy: {
      createdAt: "asc",
    },
    take: 50,
  });

  await Promise.all(events.map((event) => enqueueWalletOutboxJob(event.id)));
}

async function sweepPendingMedia() {
  const mediaObjects = await prisma.mediaObject.findMany({
    where: {
      processingStatus: "PENDING",
      deletedAt: null,
      NOT: {
        processingMetadata: {
          path: ["uploadPending"],
          equals: true,
        },
      },
    },
    orderBy: {
      createdAt: "asc",
    },
    take: 25,
  });

  await Promise.all(mediaObjects.map((media) => enqueueMediaProcessingJob(media.id)));
}

async function sweepMissingCreatorRollups() {
  const users = await prisma.user.findMany({
    where: {
      creatorRollup: null,
    },
    select: {
      id: true,
    },
    take: 100,
  });

  await Promise.all(
    users.map((user) =>
      refreshCreatorRollup(prisma, user.id).catch(() => undefined),
    ),
  );
}

async function runSafely(label: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    Sentry.captureException(error, {
      tags: {
        workerOperation: label,
      },
    });
    console.error(`[workers] ${label} failed`, error);
  }
}

async function start() {
  if (!isRedisConfigured()) {
    console.warn("Redis is not configured. Background workers are disabled.");
    return;
  }

  const connection = getRedisCommandClient();
  if (!connection) {
    console.warn("Redis connection could not be established. Background workers are disabled.");
    return;
  }

  if (!(await ensureRedisConnection(connection))) {
    console.warn("Redis is configured but unavailable. Background workers are disabled.");
    return;
  }

  const mediaWorker = new Worker(
    queueNames.media,
    async (job) => processMediaJob({ data: { mediaId: String((job.data as { mediaId: string }).mediaId) } }),
    {
      connection,
      concurrency: env.MEDIA_JOB_CONCURRENCY,
    },
  );

  const notificationWorker = new Worker(queueNames.notifications, processNotificationJob, {
    connection,
    concurrency: env.GENERAL_JOB_CONCURRENCY,
  });

  const feedRollupWorker = new Worker(
    queueNames.feedRollups,
    async (job) => refreshCreatorRollup(prisma, String((job.data as { userId: string }).userId)),
    {
      connection,
      concurrency: env.GENERAL_JOB_CONCURRENCY,
    },
  );

  const walletOutboxWorker = new Worker(queueNames.walletOutbox, processWalletOutboxJob, {
    connection,
    concurrency: env.GENERAL_JOB_CONCURRENCY,
  });

  const sweepTimers = [
    setInterval(() => void runSafely("outbox sweep", sweepPendingOutbox), 10_000),
    setInterval(() => void runSafely("media sweep", sweepPendingMedia), 30_000),
    setInterval(() => void runSafely("creator rollup sweep", sweepMissingCreatorRollups), 300_000),
  ];

  const shutdown = async () => {
    sweepTimers.forEach((timer) => clearInterval(timer));
    await Promise.all([
      mediaWorker.close(),
      notificationWorker.close(),
      feedRollupWorker.close(),
      walletOutboxWorker.close(),
    ]);
    await prisma.$disconnect();
    await closeRedisConnections();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  await Promise.all([
    runSafely("initial outbox sweep", sweepPendingOutbox),
    runSafely("initial media sweep", sweepPendingMedia),
    runSafely("initial creator rollup sweep", sweepMissingCreatorRollups),
  ]);
}

start().catch(async (error) => {
  Sentry.captureException(error);
  console.error(error);
  await prisma.$disconnect().catch(() => undefined);
  await closeRedisConnections().catch(() => undefined);
  process.exit(1);
});
