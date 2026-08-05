import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getPresenceStorageRefreshIntervalMs,
  shouldBroadcastPresenceReinforcement,
  shouldRefreshStoredPresence,
} from "../backend/src/lib/presence-policy";

describe("presence heartbeat policy", () => {
  it("refreshes Redis well before the presence TTL expires", () => {
    assert.equal(getPresenceStorageRefreshIntervalMs(75), 45_000);
    assert.equal(
      shouldRefreshStoredPresence({
        reason: "presence_ping",
        lastRefreshedAt: 10_000,
        now: 54_999,
        ttlSeconds: 75,
      }),
      false,
    );
    assert.equal(
      shouldRefreshStoredPresence({
        reason: "presence_ping",
        lastRefreshedAt: 10_000,
        now: 55_000,
        ttlSeconds: 75,
      }),
      true,
    );
  });

  it("keeps user activity immediate without rebroadcasting routine heartbeats", () => {
    assert.equal(
      shouldRefreshStoredPresence({
        reason: "typing_start",
        lastRefreshedAt: 50_000,
        now: 50_001,
        ttlSeconds: 75,
      }),
      true,
    );
    assert.equal(shouldBroadcastPresenceReinforcement("presence_ping"), false);
    assert.equal(shouldBroadcastPresenceReinforcement("typing_start"), true);
  });
});
