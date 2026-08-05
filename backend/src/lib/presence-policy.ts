export function getPresenceStorageRefreshIntervalMs(ttlSeconds: number) {
  return Math.max(10_000, Math.floor(ttlSeconds * 1000 * 0.6));
}

export function shouldRefreshStoredPresence(input: {
  reason: string;
  lastRefreshedAt: number;
  now: number;
  ttlSeconds: number;
}) {
  if (input.reason !== "presence_ping") {
    return true;
  }

  return (
    input.now - input.lastRefreshedAt >=
    getPresenceStorageRefreshIntervalMs(input.ttlSeconds)
  );
}

export function shouldBroadcastPresenceReinforcement(reason: string) {
  return reason !== "presence_ping";
}
