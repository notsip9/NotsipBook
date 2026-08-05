import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Redis } from "ioredis";
import { ensureRedisConnection } from "../backend/src/lib/redis";

describe("Redis readiness", () => {
  it("uses an expiring write probe", async () => {
    const calls: unknown[][] = [];
    const client = {
      status: "ready",
      set: async (...args: unknown[]) => {
        calls.push(args);
        return "OK";
      },
      disconnect: () => undefined,
    } as unknown as Redis;

    assert.equal(await ensureRedisConnection(client), true);
    assert.deepEqual(calls, [
      ["notsipbook:health:probe", "ready", "EX", 30],
    ]);
  });

  it("marks Redis unavailable when writes are quota-blocked", async () => {
    let disconnected = false;
    const client = {
      status: "ready",
      set: async () => {
        throw new Error("ERR max requests limit exceeded");
      },
      disconnect: () => {
        disconnected = true;
      },
    } as unknown as Redis;

    assert.equal(await ensureRedisConnection(client), false);
    assert.equal(disconnected, true);
  });
});
