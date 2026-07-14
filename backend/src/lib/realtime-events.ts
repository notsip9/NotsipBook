import { getRedisPublisher } from "./redis";

export const REALTIME_EVENTS_CHANNEL = "notsipbook:realtime";

export type RealtimeRoomEvent = {
  room: string;
  event: string;
  payload: unknown;
};

export async function publishRealtimeRoomEvent(input: RealtimeRoomEvent) {
  const redis = getRedisPublisher();
  if (!redis) {
    return false;
  }

  try {
    await redis.publish(REALTIME_EVENTS_CHANNEL, JSON.stringify(input));
    return true;
  } catch {
    return false;
  }
}

export function parseRealtimeRoomEvent(payload: string): RealtimeRoomEvent | null {
  try {
    const parsed = JSON.parse(payload) as RealtimeRoomEvent;
    if (!parsed || typeof parsed.room !== "string" || typeof parsed.event !== "string") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}
