import IORedis, { type Redis, type RedisOptions } from "ioredis";
import { env } from "./env";

let commandClient: Redis | null | undefined;
let pubClient: Redis | null | undefined;
let subClient: Redis | null | undefined;
const reportedRedisErrors = new Set<string>();
const REDIS_CONNECT_TIMEOUT_MS = 2_500;
const REDIS_PROBE_KEY = "notsipbook:health:probe";
const REDIS_PROBE_TTL_SECONDS = 30;

function buildRedisOptions(): RedisOptions {
  return {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    enableReadyCheck: true,
    connectTimeout: 3_000,
    retryStrategy(attempt) {
      return Math.min(attempt * 250, 2_000);
    },
  };
}

function attachRedisErrorHandler(client: Redis, label: string) {
  client.on("error", (error) => {
    const message = error instanceof Error ? error.message : String(error);
    const fingerprint = `${label}:${message}`;
    if (reportedRedisErrors.has(fingerprint)) {
      return;
    }

    reportedRedisErrors.add(fingerprint);
    console.warn(`[redis:${label}] ${message}`);
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Redis connection timed out."));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

function disableSharedRedisClient(client: Redis) {
  if (commandClient === client) {
    commandClient = null;
  }

  if (pubClient === client) {
    pubClient = null;
  }

  if (subClient === client) {
    subClient = null;
  }
}

function createRedisClient(label: string): Redis | null {
  if (!env.REDIS_URL) {
    return null;
  }

  const client = new IORedis(env.REDIS_URL, buildRedisOptions());
  attachRedisErrorHandler(client, label);
  return client;
}

export function createDedicatedRedisClient(label = "dedicated") {
  return createRedisClient(label);
}

export function isRedisConfigured() {
  return Boolean(env.REDIS_URL);
}

export function getRedisCommandClient() {
  if (commandClient === undefined) {
    commandClient = createRedisClient("command");
  }

  return commandClient;
}

export function getRedisPublisher() {
  if (pubClient === undefined) {
    pubClient = createRedisClient("publisher");
  }

  return pubClient;
}

export function getRedisSubscriber() {
  if (subClient === undefined) {
    subClient = createRedisClient("subscriber");
  }

  return subClient;
}

export async function ensureRedisConnection(client: Redis | null | undefined) {
  if (!client) {
    return false;
  }

  try {
    if (client.status === "wait") {
      await withTimeout(client.connect(), REDIS_CONNECT_TIMEOUT_MS);
    }

    if (client.status === "end") {
      disableSharedRedisClient(client);
      return false;
    }

    // PING and GET can remain available after Upstash blocks write commands.
    // Probe the write capability required by queues, presence, and rate limits.
    await withTimeout(
      client.set(REDIS_PROBE_KEY, "ready", "EX", REDIS_PROBE_TTL_SECONDS),
      REDIS_CONNECT_TIMEOUT_MS,
    );
    return true;
  } catch {
    disableSharedRedisClient(client);
    client.disconnect();
    return false;
  }
}

export async function closeRedisConnections() {
  await Promise.all(
    [commandClient, pubClient, subClient]
      .filter((client): client is Redis => Boolean(client))
      .map((client) => client.quit().catch(() => client.disconnect())),
  );
  commandClient = undefined;
  pubClient = undefined;
  subClient = undefined;
}
