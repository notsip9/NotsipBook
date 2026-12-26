import "../../backend/src/instrumentation";
import * as Sentry from "@sentry/node";
import { MediaPurpose, NotificationType, Prisma, PrismaClient } from "@prisma/client";
import { Worker } from "bullmq";
import { env } from "../../backend/src/lib/env";
import { processMediaObject } from "../../backend/src/lib/media-processing";
import { cleanupOwnedMediaReferences } from "../../backend/src/lib/media-cleanup";
import { refreshCreatorRollup } from "../../backend/src/lib/creator-rollups";
import { queueNames, enqueueMediaProcessingJob, enqueueWalletOutboxJob } from "../../backend/src/lib/queues";
import { runDailyAnchor } from "../../wallet-service/src/lib/nb-anchors";
import { ensureRedisConnection, getRedisCommandClient, isRedisConfigured, closeRedisConnections } from "../../backend/src/lib/redis";
import { publishRealtimeRoomEvent } from "../../backend/src/lib/realtime-events";
import { materializeWalletTransferMessage } from "../../backend/src/lib/wallet-materializer";
import { notificationActorSelect } from "../../backend/src/lib/users";
import { deleteMediaObject } from "../../backend/src/lib/media";

const OUTBOX_PROCESSING_STALE_MS = 5 * 60 * 1000;
const ABANDONED_UPLOAD_RESERVATION_MS = 6 * 60 * 60 * 1000;
const fallbackMediaInFlight = new Set<string>();

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

async function processWithConcurrency<T>(
  items: T[],
  concurrency: number,
  action: (item: T) => Promise<void>,
) {
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const item = items[nextIndex];
        nextIndex += 1;
        await action(item);
      }
    }),
  );
}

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

async function processMediaJob(
  job: { data: { mediaId: string } },
  options: { publishRealtime?: boolean } = {},
) {
  const media = await processMediaObject(prisma, String(job.data.mediaId));
  if (!media) {
    return;
  }

  if (options.publishRealtime === false) {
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

async function sweepPendingOutbox(mode: "queue" | "direct" = "queue") {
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

  if (mode === "queue") {
    await Promise.all(events.map((event) => enqueueWalletOutboxJob(event.id)));
    return;
  }

  await processWithConcurrency(
    events,
    env.GENERAL_JOB_CONCURRENCY,
    async (event) =>
      runSafely(
        `wallet outbox fallback ${event.id}`,
        () => processWalletOutboxJob({ data: { eventId: event.id } }),
      ),
  );
}

async function sweepPendingMedia(mode: "queue" | "direct" = "queue") {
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

  if (mode === "queue") {
    await Promise.all(mediaObjects.map((media) => enqueueMediaProcessingJob(media.id)));
    return;
  }

  await processWithConcurrency(
    mediaObjects,
    env.MEDIA_JOB_CONCURRENCY,
    async (media) => {
      if (fallbackMediaInFlight.has(media.id)) {
        return;
      }

      fallbackMediaInFlight.add(media.id);
      try {
        await runSafely(
          `media fallback ${media.id}`,
          () => processMediaJob({ data: { mediaId: media.id } }, { publishRealtime: false }),
        );
      } finally {
        fallbackMediaInFlight.delete(media.id);
      }
    },
  );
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

async function sweepAbandonedUploadReservations() {
  const staleCutoff = new Date(Date.now() - ABANDONED_UPLOAD_RESERVATION_MS);
  const reservations = await prisma.mediaObject.findMany({
    where: {
      processingStatus: "PENDING",
      deletedAt: null,
      createdAt: {
        lte: staleCutoff,
      },
      processingMetadata: {
        path: ["uploadPending"],
        equals: true,
      },
    },
    select: {
      id: true,
      objectKey: true,
      processingMetadata: true,
    },
    orderBy: {
      createdAt: "asc",
    },
    take: 100,
  });

  for (const reservation of reservations) {
    await deleteMediaObject(reservation.objectKey).catch((error) => {
      Sentry.captureException(error, {
        tags: {
          workerOperation: "abandoned upload cleanup",
        },
        extra: {
          mediaId: reservation.id,
        },
      });
    });

    const existingMetadata =
      reservation.processingMetadata &&
      typeof reservation.processingMetadata === "object" &&
      !Array.isArray(reservation.processingMetadata)
        ? (reservation.processingMetadata as Record<string, unknown>)
        : {};
    await prisma.mediaObject.updateMany({
      where: {
        id: reservation.id,
        deletedAt: null,
        processingMetadata: {
          path: ["uploadPending"],
          equals: true,
        },
      },
      data: {
        deletedAt: new Date(),
        processingMetadata: {
          ...existingMetadata,
          uploadPending: false,
          uploadAbandonedAt: new Date().toISOString(),
        } as Prisma.InputJsonValue,
      },
    });
  }
}

async function sweepExpiredUpdates() {
  const updates = await prisma.update.findMany({
    where: {
      expiresAt: {
        lte: new Date(),
      },
    },
    select: {
      id: true,
      userId: true,
      mediaUrl: true,
    },
    orderBy: {
      expiresAt: "asc",
    },
    take: 100,
  });

  for (const update of updates) {
    const cleanup = await cleanupOwnedMediaReferences(prisma, {
      ownerId: update.userId,
      purpose: MediaPurpose.UPDATE,
      urls: [update.mediaUrl],
    });
    if (cleanup.failures.length > 0) {
      cleanup.failures.forEach((failure) => {
        Sentry.captureException(failure.error, {
          tags: {
            workerOperation: "expired update cleanup",
          },
          extra: {
            updateId: update.id,
            mediaId: failure.mediaId,
          },
        });
      });
      continue;
    }

    await prisma.update.deleteMany({
      where: {
        id: update.id,
        expiresAt: {
          lte: new Date(),
        },
      },
    });
  }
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

async function startSweepRuntime(
  mode: "queue" | "direct",
  queueWorkers: Worker[] = [],
) {
  const sweepTimers = [
    setInterval(() => void runSafely("outbox sweep", () => sweepPendingOutbox(mode)), 10_000),
    setInterval(() => void runSafely("media sweep", () => sweepPendingMedia(mode)), 30_000),
    setInterval(() => void runSafely("abandoned upload sweep", sweepAbandonedUploadReservations), 15 * 60_000),
    setInterval(() => void runSafely("creator rollup sweep", sweepMissingCreatorRollups), 300_000),
    setInterval(() => void runSafely("expired update sweep", sweepExpiredUpdates), 300_000),
  ];

  const shutdown = async () => {
    sweepTimers.forEach((timer) => clearInterval(timer));
    await Promise.all(queueWorkers.map((worker) => worker.close()));
    await prisma.$disconnect();
    await closeRedisConnections();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  await Promise.all([
    runSafely("initial outbox sweep", () => sweepPendingOutbox(mode)),
    runSafely("initial media sweep", () => sweepPendingMedia(mode)),
    runSafely("initial abandoned upload sweep", sweepAbandonedUploadReservations),
    runSafely("initial creator rollup sweep", sweepMissingCreatorRollups),
    runSafely("initial expired update sweep", sweepExpiredUpdates),
  ]);
}

async function startDatabaseFallback(reason: string) {
  console.warn(`${reason} Running database-backed fallback sweeps without Redis.`);
  await startSweepRuntime("direct");
}

async function start() {
  if (!isRedisConfigured()) {
    await startDatabaseFallback("Redis is not configured.");
    return;
  }

  const connection = getRedisCommandClient();
  if (!connection) {
    await startDatabaseFallback("Redis connection could not be established.");
    return;
  }

  if (!(await ensureRedisConnection(connection))) {
    await startDatabaseFallback("Redis is configured but unavailable.");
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

  const nbAnchorWorker = new Worker(
    queueNames.nbAnchor,
    async (job) => {
      const data = (job.data ?? {}) as { date?: string };
      await runDailyAnchor(prisma, data.date ? new Date(data.date) : undefined);
    },
    {
      connection,
      concurrency: 1,
    },
  );

  await startSweepRuntime("queue", [
    mediaWorker,
    notificationWorker,
    feedRollupWorker,
    walletOutboxWorker,
    nbAnchorWorker,
  ]);
}

start().catch(async (error) => {
  Sentry.captureException(error);
  console.error(error);
  await prisma.$disconnect().catch(() => undefined);
  await closeRedisConnections().catch(() => undefined);
  process.exit(1);
});
