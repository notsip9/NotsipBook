import type { NotificationType, Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { enqueueNotificationJob } from "./queues";
import { publishRealtimeRoomEvent } from "./realtime-events";
import { notificationActorSelect } from "./users";

const IMPORTANT_NOTIFICATION_TYPES: NotificationType[] = [
  "FRIEND_REQUEST",
  "FRIEND_ACCEPTED",
  "FRIEND_REJECTED",
  "POST_LIKE",
  "POST_COMMENT",
  "MESSAGE",
  "FOLLOW",
  "UPDATE",
  "COMMUNITY",
  "CALL",
  "REPORT",
  "SYSTEM",
];

type NotificationContext = Pick<FastifyInstance, "prisma"> & {
  io?: FastifyInstance["io"];
};

export async function createNotification(
  fastify: NotificationContext,
  input: {
    userId: string;
    actorId?: string | null;
    type: NotificationType;
    data?: Prisma.InputJsonValue;
  },
) {
  if (!IMPORTANT_NOTIFICATION_TYPES.includes(input.type)) {
    return null;
  }

  const queued = await enqueueNotificationJob({
    userId: input.userId,
    actorId: input.actorId ?? null,
    type: input.type,
    data: input.data ?? {},
  });

  if (queued) {
    return null;
  }

  const notification = await fastify.prisma.notification.create({
    data: {
      userId: input.userId,
      actorId: input.actorId ?? null,
      type: input.type,
      data: input.data ?? {},
    },
    include: {
      actor: {
        select: notificationActorSelect,
      },
    },
  });

  if (fastify.io) {
    fastify.io.to(`user:${input.userId}`).emit("notification_receive", notification);
  } else {
    await publishRealtimeRoomEvent({
      room: `user:${input.userId}`,
      event: "notification_receive",
      payload: notification,
    });
  }
  return notification;
}
