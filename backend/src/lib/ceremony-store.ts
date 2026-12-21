/**
 * Short-lived ceremony state for WebAuthn.
 *
 * A registration or authentication ceremony needs a server-held challenge that
 * is used exactly once. Redis is used when configured so the challenge survives
 * a restart and works across instances; the in-memory fallback exists only so a
 * single-process development server still works.
 */

import { ensureRedisConnection, getRedisCommandClient } from "./redis";

const DEFAULT_TTL_SECONDS = 5 * 60;
const MAX_MEMORY_ENTRIES = 5_000;

type MemoryEntry = { value: string; expiresAt: number };
const memory = new Map<string, MemoryEntry>();

function sweepMemory(now: number): void {
  for (const [key, entry] of memory) {
    if (entry.expiresAt <= now) {
      memory.delete(key);
    }
  }
  while (memory.size > MAX_MEMORY_ENTRIES) {
    const oldest = memory.keys().next();
    if (oldest.done) {
      break;
    }
    memory.delete(oldest.value);
  }
}

export async function putCeremony(key: string, value: unknown, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<void> {
  const payload = JSON.stringify(value);
  const client = getRedisCommandClient();

  if (client && (await ensureRedisConnection(client))) {
    await client.set(key, payload, "EX", ttlSeconds);
    return;
  }

  const now = Date.now();
  sweepMemory(now);
  memory.set(key, { value: payload, expiresAt: now + ttlSeconds * 1000 });
}

/** Read and delete in one step: a challenge can never be replayed. */
export async function takeCeremony<T>(key: string): Promise<T | null> {
  const client = getRedisCommandClient();

  if (client && (await ensureRedisConnection(client))) {
    const raw = await client.getdel(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  const entry = memory.get(key);
  memory.delete(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }
  return JSON.parse(entry.value) as T;
}

/** Test-only: clear the in-memory fallback. */
export function clearCeremonyMemory(): void {
  memory.clear();
}
