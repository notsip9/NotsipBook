import { env } from "./env";
import { getRedisCommandClient } from "./redis";

function getUserSocketsKey(userId: string) {
  return `presence:user:${userId}`;
}

function getSocketKey(socketId: string) {
  return `presence:socket:${socketId}`;
}

class PresenceStore {
  private readonly socketsByUser = new Map<string, Set<string>>();

  private async persistRedisSocket(userId: string, socketId: string) {
    const redis = getRedisCommandClient();
    if (!redis) {
      return;
    }

    await redis
      .eval(
        `
          redis.call("SADD", KEYS[1], ARGV[1])
          redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[3])
          return 1
        `,
        2,
        getUserSocketsKey(userId),
        getSocketKey(socketId),
        socketId,
        userId,
        String(env.PRESENCE_TTL_SECONDS),
      )
      .catch(() => undefined);
  }

  private async pruneRedisSockets(userId: string) {
    const redis = getRedisCommandClient();
    if (!redis) {
      return 0;
    }

    let sockets: string[] = [];
    try {
      sockets = await redis.smembers(getUserSocketsKey(userId));
    } catch {
      return 0;
    }

    if (sockets.length === 0) {
      return 0;
    }

    const pipeline = redis.pipeline();
    sockets.forEach((socketId) => {
      pipeline.exists(getSocketKey(socketId));
    });
    let results: Awaited<ReturnType<typeof pipeline.exec>>;
    try {
      results = await pipeline.exec();
    } catch {
      return 0;
    }

    const liveSockets: string[] = [];
    const staleSockets: string[] = [];

    sockets.forEach((socketId, index) => {
      const existsResult = results?.[index]?.[1];
      if (Number(existsResult ?? 0) > 0) {
        liveSockets.push(socketId);
      } else {
        staleSockets.push(socketId);
      }
    });

    if (staleSockets.length > 0) {
      await redis.srem(getUserSocketsKey(userId), ...staleSockets).catch(() => undefined);
    }

    if (liveSockets.length === 0) {
      await redis.del(getUserSocketsKey(userId)).catch(() => undefined);
    }

    return liveSockets.length;
  }

  private getLocalCount(userId: string) {
    return this.socketsByUser.get(userId)?.size ?? 0;
  }

  async add(userId: string, socketId: string) {
    const wasOnline = await this.isOnline(userId);
    const existing = this.socketsByUser.get(userId) ?? new Set<string>();
    existing.add(socketId);
    this.socketsByUser.set(userId, existing);

    await this.persistRedisSocket(userId, socketId);

    return !wasOnline;
  }

  async touch(userId: string, socketId: string) {
    const existing = this.socketsByUser.get(userId) ?? new Set<string>();
    existing.add(socketId);
    this.socketsByUser.set(userId, existing);

    await this.persistRedisSocket(userId, socketId);
  }

  async remove(userId: string, socketId: string) {
    const existing = this.socketsByUser.get(userId);
    const redis = getRedisCommandClient();
    if (redis) {
      await redis
        .multi()
        .del(getSocketKey(socketId))
        .srem(getUserSocketsKey(userId), socketId)
        .exec()
        .catch(() => undefined);
    }

    if (existing) {
      existing.delete(socketId);
      if (existing.size === 0) {
        this.socketsByUser.delete(userId);
      }
    }

    const stillOnline = await this.isOnline(userId);
    return !stillOnline;
  }

  async getConnectionCount(userId: string) {
    const localCount = this.getLocalCount(userId);
    const remoteCount = await this.pruneRedisSockets(userId);
    return Math.max(localCount, remoteCount);
  }

  async isOnline(userId: string) {
    if (this.getLocalCount(userId) > 0) {
      return true;
    }

    return (await this.pruneRedisSockets(userId)) > 0;
  }
}

export const presenceStore = new PresenceStore();
