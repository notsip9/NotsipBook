import type { FastifyPluginAsync } from "fastify";
import { NotificationType, Prisma } from "@prisma/client";
import { z } from "zod";
import { getAcceptedFriendIds } from "../../lib/social";
import { buildAccessibleContentWhere, buildUnblockedAuthorWhere } from "../../lib/visibility";

const activityQuerySchema = z.object({
  callsSeenAfter: z.string().datetime().optional(),
});
const IMPORTANT_NOTIFICATION_TYPES: NotificationType[] = ["FRIEND_REQUEST", "FRIEND_ACCEPTED", "FRIEND_REJECTED", "SYSTEM"];

const activityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/activity/counts",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = activityQuerySchema.parse(request.query);
      const viewerId = request.authUser!.sub;
      const callsSeenAfter = query.callsSeenAfter ? new Date(query.callsSeenAfter) : null;

      const [friendIds, followingRows] = await Promise.all([
        getAcceptedFriendIds(fastify.prisma, viewerId),
        fastify.prisma.follow.findMany({
          where: {
            followerId: viewerId,
          },
          select: {
            followingId: true,
          },
        }),
      ]);

      const [
        unreadChatRows,
        pendingJoinRequestCount,
        incomingFriendRequestCount,
        unreadNotificationCount,
        missedCallCount,
        unreadUpdateAuthors,
      ] = await Promise.all([
        fastify.prisma.$queryRaw<Array<{ unreadCount: number }>>(Prisma.sql`
          SELECT COUNT(*)::int AS "unreadCount"
          FROM messages m
          JOIN chat_members viewer_member
            ON viewer_member.chat_id = m.chat_id
           AND viewer_member.user_id = ${viewerId}
          LEFT JOIN hidden_messages hm
            ON hm.message_id = m.id
           AND hm.user_id = ${viewerId}
          LEFT JOIN message_reads mr
            ON mr.message_id = m.id
           AND mr.user_id = ${viewerId}
          WHERE m.sender_id <> ${viewerId}
            AND m.is_deleted = false
            AND m.deleted_at IS NULL
            AND hm.message_id IS NULL
            AND mr.message_id IS NULL
            AND (m.expires_at IS NULL OR m.expires_at > NOW())
            AND (
              (
                viewer_member.cleared_at IS NULL
                AND viewer_member.deleted_at IS NULL
              )
              OR m.created_at > GREATEST(
                COALESCE(viewer_member.cleared_at, to_timestamp(0)),
                COALESCE(viewer_member.deleted_at, to_timestamp(0))
              )
            )
        `),
        fastify.prisma.chatJoinRequest.count({
          where: {
            status: "PENDING",
            chat: {
              type: "GROUP",
              members: {
                some: {
                  userId: viewerId,
                  role: "ADMIN",
                },
              },
            },
          },
        }),
        fastify.prisma.friendship.count({
          where: {
            receiverId: viewerId,
            status: "PENDING",
          },
        }),
        fastify.prisma.notification.count({
          where: {
            userId: viewerId,
            isRead: false,
            type: {
              in: IMPORTANT_NOTIFICATION_TYPES,
            },
          },
        }),
        fastify.prisma.call.count({
          where: {
            receiverId: viewerId,
            status: "MISSED",
            ...(callsSeenAfter ? { startedAt: { gt: callsSeenAfter } } : {}),
          },
        }),
        fastify.prisma.update.findMany({
          where: {
            userId: {
              not: viewerId,
            },
            expiresAt: {
              gt: new Date(),
            },
            views: {
              none: {
                viewerId,
              },
            },
            ...buildUnblockedAuthorWhere({ viewerId }),
            ...buildAccessibleContentWhere({
              viewerId,
              friendIds,
              followingIds: followingRows.map((row) => row.followingId),
            }),
          },
          select: {
            userId: true,
          },
          distinct: ["userId"],
        }),
      ]);

      const counts = {
        chats: unreadChatRows[0]?.unreadCount ?? 0,
        updates: unreadUpdateAuthors.length,
        communities: pendingJoinRequestCount,
        calls: missedCallCount,
        friendRequests: incomingFriendRequestCount,
        notifications: unreadNotificationCount,
      };

      return {
        counts: {
          ...counts,
          profile: counts.friendRequests > 0 ? 1 : 0,
          totalChatsTab: counts.chats + counts.updates + counts.communities + counts.calls,
          totalFeedTab: 0,
        },
      };
    },
  );
};

export default activityRoutes;
