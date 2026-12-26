import { Queue, type JobsOptions } from "bullmq";
import { env } from "./env";
import { getRedisCommandClient, isRedisConfigured } from "./redis";

export const queueNames = {
  media: `${env.QUEUE_PREFIX}-media-processing`,
  notifications: `${env.QUEUE_PREFIX}-notifications`,
  feedRollups: `${env.QUEUE_PREFIX}-feed-rollups`,
  walletOutbox: `${env.QUEUE_PREFIX}-wallet-outbox`,
  nbAnchor: `${env.QUEUE_PREFIX}-nb-anchor`,
} as const;

type QueueName = (typeof queueNames)[keyof typeof queueNames];

let queues: Map<QueueName, Queue> | null = null;
let queuesDisabled = false;

function disableQueues(reason: string) {
  if (queuesDisabled) {
    return;
  }

  queuesDisabled = true;
  console.warn(`[queues] ${reason}`);
}

function getQueue(name: QueueName) {
  if (!isRedisConfigured() || queuesDisabled) {
    return null;
  }

  const connection = getRedisCommandClient();
  if (!connection) {
    disableQueues("Redis queue backend is unavailable. Falling back to inline execution where supported.");
    return null;
  }

  if (!queues) {
    queues = new Map();
  }

  if (!queues.has(name)) {
    try {
      queues.set(
        name,
        new Queue(name, {
          connection,
          defaultJobOptions: {
            removeOnComplete: 1000,
            removeOnFail: 1000,
          },
        }),
      );
    } catch (error) {
      disableQueues(error instanceof Error ? error.message : "Queue backend initialization failed.");
      return null;
    }
  }

  return queues.get(name)!;
}

async function enqueue<T>(name: QueueName, jobName: string, data: T, options?: JobsOptions) {
  const queue = getQueue(name);
  if (!queue) {
    return false;
  }

  try {
    await queue.add(jobName, data, options);
    return true;
  } catch (error) {
    disableQueues(error instanceof Error ? error.message : "Queue add failed.");
    await queue.close().catch(() => undefined);
    queues?.delete(name);
    return false;
  }
}

export async function enqueueMediaProcessingJob(mediaId: string) {
  return enqueue(queueNames.media, "media.process", { mediaId }, { jobId: `media-${mediaId}` });
}

export async function enqueueNotificationJob(input: {
  userId: string;
  actorId?: string | null;
  type: string;
  data?: unknown;
}) {
  return enqueue(queueNames.notifications, "notification.deliver", input);
}

export async function enqueueFeedRollupJob(userId: string) {
  return enqueue(queueNames.feedRollups, "feed.rollup", { userId }, { jobId: `feed-${userId}` });
}

export async function enqueueWalletOutboxJob(eventId: string) {
  return enqueue(queueNames.walletOutbox, "wallet.outbox", { eventId }, { jobId: `wallet-outbox-${eventId}` });
}

export async function enqueueNbAnchorJob(input: { date?: string; manifestId?: string } = {}) {
  const jobKey = input.manifestId ?? input.date ?? new Date().toISOString().slice(0, 10);
  return enqueue(queueNames.nbAnchor, "nb.anchor", input, { jobId: `nb-anchor-${jobKey}` });
}

export async function closeQueues() {
  if (!queues) {
    return;
  }

  await Promise.all(Array.from(queues.values()).map((queue) => queue.close().catch(() => undefined)));
  queues = null;
}
