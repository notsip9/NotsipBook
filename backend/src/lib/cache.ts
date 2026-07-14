import { createHash } from "node:crypto";
import { getRedisCommandClient } from "./redis";

function buildCacheKey(prefix: string, rawKey: string) {
  const digest = createHash("sha256").update(rawKey).digest("hex");
  return `${prefix}:${digest}`;
}

export async function getOrSetJsonCache<T>(
  prefix: string,
  rawKey: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
) {
  const redis = getRedisCommandClient();
  if (!redis) {
    return loader();
  }

  const cacheKey = buildCacheKey(prefix, rawKey);
  try {
    const cached = await redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached) as T;
    }

    const value = await loader();
    await redis.set(cacheKey, JSON.stringify(value), "EX", ttlSeconds);
    return value;
  } catch {
    return loader();
  }
}

export async function invalidateJsonCachePrefix(prefix: string) {
  const redis = getRedisCommandClient();
  if (!redis) {
    return;
  }

  try {
    let cursor = "0";
    do {
      const [nextCursor, keys] = await redis.scan(cursor, "MATCH", `${prefix}:*`, "COUNT", 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== "0");
  } catch {
    // Cache invalidation should never block the user action itself.
  }
}
