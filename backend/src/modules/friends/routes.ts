import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { badRequest, notFound } from "../../lib/errors";
import { createNotification } from "../../lib/notifications";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { enqueueFeedRollupJob } from "../../lib/queues";
import { getAcceptedFriendIds, hasBlockBetween } from "../../lib/social";
import { getLivePresenceByUserIds, serializeViewerFacingUser, viewerFacingUserSelect } from "../../lib/users";

const requestSchema = z.object({
  receiverId: z.string().uuid(),
});

const requestActionSchema = z.object({
  requestId: z.string().uuid().optional(),
  requesterId: z.string().uuid().optional(),
  receiverId: z.string().uuid().optional(),
});

async function resolvePendingRequest(
  fastify: FastifyInstance,
  currentUserId: string,
  input: z.infer<typeof requestActionSchema>,
) {
  const clauses = [];

  if (input.requestId) {
    clauses.push({ id: input.requestId });
  }

  if (input.requesterId) {
    clauses.push({
      requesterId: input.requesterId,
      receiverId: currentUserId,
    });
  }

  if (input.receiverId) {
    clauses.push({
      requesterId: currentUserId,
      receiverId: input.receiverId,
    });
  }

  if (clauses.length === 0) {
    throw badRequest("A friend request identifier is required.");
  }

  return fastify.prisma.friendship.findFirst({
    where: {
      status: "PENDING",
      OR: clauses,
    },
  });
}

async function markFriendRequestNotificationsRead(
  fastify: FastifyInstance,
  friendship: { id: string; requesterId: string; receiverId: string },
) {
  await fastify.prisma.notification.updateMany({
    where: {
      userId: friendship.receiverId,
      actorId: friendship.requesterId,
      type: "FRIEND_REQUEST",
      isRead: false,
      data: {
        path: ["friendshipId"],
        equals: friendship.id,
      },
    },
    data: {
      isRead: true,
    },
  });
}

function emitFriendGraphUpdate(
  fastify: FastifyInstance,
  userIds: string[],
  payload: {
    reason: "request_sent" | "request_accepted" | "request_rejected" | "request_cancelled" | "friend_removed";
    friendshipId?: string;
    requesterId?: string;
    receiverId?: string;
    at?: string;
  },
) {
  const uniqueUserIds = Array.from(new Set(userIds));
  uniqueUserIds.forEach((userId) => {
    fastify.io.to(`user:${userId}`).emit("friends_updated", {
      ...payload,
      userId,
      at: payload.at ?? new Date().toISOString(),
    });
  });
}

const friendsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/friends/request",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = requestSchema.parse(request.body);
      const requesterId = request.authUser!.sub;

      if (body.receiverId === requesterId) {
        throw badRequest("You cannot add yourself.");
      }

      if (await hasBlockBetween(fastify.prisma, requesterId, body.receiverId)) {
        throw badRequest("Friend request cannot be sent.");
      }

      const existing = await fastify.prisma.friendship.findFirst({
        where: {
          OR: [
            { requesterId, receiverId: body.receiverId },
            { requesterId: body.receiverId, receiverId: requesterId },
          ],
        },
      });

      if (existing?.status === "ACCEPTED") {
        return { friendship: existing };
      }

      if (existing?.status === "PENDING" && existing.receiverId === requesterId) {
        const accepted = await fastify.prisma.friendship.update({
          where: { id: existing.id },
          data: { status: "ACCEPTED" },
        });
        await markFriendRequestNotificationsRead(fastify, accepted);

        await createNotification(fastify, {
          userId: body.receiverId,
          actorId: requesterId,
          type: "FRIEND_ACCEPTED",
          data: { friendshipId: accepted.id },
        });

        emitFriendGraphUpdate(fastify, [accepted.requesterId, accepted.receiverId], {
          reason: "request_accepted",
          friendshipId: accepted.id,
          requesterId: accepted.requesterId,
          receiverId: accepted.receiverId,
        });
        await enqueueFeedRollupJob(accepted.requesterId);
        await enqueueFeedRollupJob(accepted.receiverId);

        return { friendship: accepted };
      }

      if (existing?.status === "PENDING") {
        return { friendship: existing };
      }

      const friendship = existing
        ? await fastify.prisma.friendship.update({
            where: { id: existing.id },
            data: {
              requesterId,
              receiverId: body.receiverId,
              status: "PENDING",
            },
          })
        : await fastify.prisma.friendship.create({
            data: {
              requesterId,
              receiverId: body.receiverId,
            },
          });

      await createNotification(fastify, {
        userId: body.receiverId,
        actorId: requesterId,
        type: "FRIEND_REQUEST",
        data: { friendshipId: friendship.id },
      });

      emitFriendGraphUpdate(fastify, [requesterId, body.receiverId], {
        reason: "request_sent",
        friendshipId: friendship.id,
        requesterId,
        receiverId: body.receiverId,
      });

      return { friendship };
    },
  );

  fastify.post(
    "/friends/accept",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = requestActionSchema.parse(request.body);
      const friendship = await resolvePendingRequest(fastify, request.authUser!.sub, body);

      if (!friendship || friendship.receiverId !== request.authUser!.sub) {
        throw notFound("Pending request not found.");
      }

      const updated = await fastify.prisma.friendship.update({
        where: { id: friendship.id },
        data: { status: "ACCEPTED" },
      });
      await markFriendRequestNotificationsRead(fastify, updated);

      await createNotification(fastify, {
        userId: updated.requesterId,
        actorId: request.authUser!.sub,
        type: "FRIEND_ACCEPTED",
        data: { friendshipId: updated.id },
      });

      emitFriendGraphUpdate(fastify, [updated.requesterId, updated.receiverId], {
        reason: "request_accepted",
        friendshipId: updated.id,
        requesterId: updated.requesterId,
        receiverId: updated.receiverId,
      });
      await enqueueFeedRollupJob(updated.requesterId);
      await enqueueFeedRollupJob(updated.receiverId);

      return { friendship: updated };
    },
  );

  fastify.post(
    "/friends/reject",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = requestActionSchema.parse(request.body);
      const friendship = await resolvePendingRequest(fastify, request.authUser!.sub, body);

      if (!friendship || friendship.receiverId !== request.authUser!.sub) {
        throw notFound("Pending request not found.");
      }

      const updated = await fastify.prisma.friendship.update({
        where: { id: friendship.id },
        data: { status: "REJECTED" },
      });
      await markFriendRequestNotificationsRead(fastify, updated);

      emitFriendGraphUpdate(fastify, [updated.requesterId, updated.receiverId], {
        reason: "request_rejected",
        friendshipId: updated.id,
        requesterId: updated.requesterId,
        receiverId: updated.receiverId,
      });

      return { friendship: updated };
    },
  );

  fastify.post(
    "/friends/cancel",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = requestActionSchema.parse(request.body);
      const friendship = await resolvePendingRequest(fastify, request.authUser!.sub, body);

      if (!friendship || friendship.requesterId !== request.authUser!.sub) {
        throw notFound("Pending request not found.");
      }

      await fastify.prisma.friendship.delete({
        where: { id: friendship.id },
      });
      await markFriendRequestNotificationsRead(fastify, friendship);

      emitFriendGraphUpdate(fastify, [friendship.requesterId, friendship.receiverId], {
        reason: "request_cancelled",
        friendshipId: friendship.id,
        requesterId: friendship.requesterId,
        receiverId: friendship.receiverId,
      });

      return { success: true };
    },
  );

  fastify.delete(
    "/friends/remove",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = z.object({ userId: z.string().uuid() }).parse(request.body);
      await fastify.prisma.friendship.deleteMany({
        where: {
          status: "ACCEPTED",
          OR: [
            { requesterId: request.authUser!.sub, receiverId: body.userId },
            { requesterId: body.userId, receiverId: request.authUser!.sub },
          ],
        },
      });
      await enqueueFeedRollupJob(request.authUser!.sub);
      await enqueueFeedRollupJob(body.userId);

      emitFriendGraphUpdate(fastify, [request.authUser!.sub, body.userId], {
        reason: "friend_removed",
        requesterId: request.authUser!.sub,
        receiverId: body.userId,
      });

      return { success: true };
    },
  );

  fastify.get(
    "/friends/list",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z
        .object({
          userId: z.string().uuid().optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const userId = query.userId ?? request.authUser!.sub;
      const { page, limit, skip } = getPagination(query);

      const [rows, total] = await Promise.all([
        fastify.prisma.friendship.findMany({
          where: {
            status: "ACCEPTED",
            OR: [{ requesterId: userId }, { receiverId: userId }],
          },
          include: {
            requester: { select: viewerFacingUserSelect },
            receiver: { select: viewerFacingUserSelect },
          },
          orderBy: { updatedAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.friendship.count({
          where: {
            status: "ACCEPTED",
            OR: [{ requesterId: userId }, { receiverId: userId }],
          },
        }),
      ]);

      const friendUsers = rows.map((friendship) =>
        friendship.requesterId === userId ? friendship.receiver : friendship.requester,
      );
      const livePresenceByUserId = await getLivePresenceByUserIds(friendUsers.map((friend) => friend.id));

      return {
        items: friendUsers.map((friend) =>
          serializeViewerFacingUser(friend, {
            isFriend: true,
            isOnline: livePresenceByUserId.get(friend.id),
          }),
        ),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/friends/requests",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const userId = request.authUser!.sub;

      const [incoming, outgoing, total] = await Promise.all([
        fastify.prisma.friendship.findMany({
          where: {
            receiverId: userId,
            status: "PENDING",
          },
          include: {
            requester: { select: viewerFacingUserSelect },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.friendship.findMany({
          where: {
            requesterId: userId,
            status: "PENDING",
          },
          include: {
            receiver: { select: viewerFacingUserSelect },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.friendship.count({
          where: {
            OR: [
              { requesterId: userId, status: "PENDING" },
              { receiverId: userId, status: "PENDING" },
            ],
          },
        }),
      ]);

      const livePresenceByUserId = await getLivePresenceByUserIds([
        ...incoming.map((entry) => entry.requester.id),
        ...outgoing.map((entry) => entry.receiver.id),
      ]);

      return {
        incoming: incoming.map((entry) => ({
          ...entry,
          requester: serializeViewerFacingUser(entry.requester, {
            isOnline: livePresenceByUserId.get(entry.requester.id),
          }),
        })),
        outgoing: outgoing.map((entry) => ({
          ...entry,
          receiver: serializeViewerFacingUser(entry.receiver, {
            isOnline: livePresenceByUserId.get(entry.receiver.id),
          }),
        })),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/friends/suggestions",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z
        .object({
          q: z.string().optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const userId = request.authUser!.sub;
      const friendIds = await getAcceptedFriendIds(fastify.prisma, userId);
      const friendIdSet = new Set(friendIds);
      const excludedIds = new Set([userId, ...friendIds]);

      const existingRelations = await fastify.prisma.friendship.findMany({
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }],
        },
        select: {
          requesterId: true,
          receiverId: true,
        },
      });

      existingRelations.forEach((entry) => {
        excludedIds.add(entry.requesterId);
        excludedIds.add(entry.receiverId);
      });

      const suggestionWhere = {
        id: {
          notIn: Array.from(excludedIds),
        },
        ...(query.q
          ? {
              OR: [
                { username: { contains: query.q, mode: "insensitive" as const } },
                { email: { contains: query.q, mode: "insensitive" as const } },
                { bio: { contains: query.q, mode: "insensitive" as const } },
              ],
            }
          : {}),
      };

      const [users, total] = await Promise.all([
        fastify.prisma.user.findMany({
          where: suggestionWhere,
          select: viewerFacingUserSelect,
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.user.count({
          where: suggestionWhere,
        }),
      ]);

      const candidateIds = users.map((candidate) => candidate.id);
      const candidateIdSet = new Set(candidateIds);
      const mutualCounts = new Map<string, number>();

      if (candidateIds.length > 0 && friendIds.length > 0) {
        const candidateFriendships = await fastify.prisma.friendship.findMany({
          where: {
            status: "ACCEPTED",
            OR: [{ requesterId: { in: candidateIds } }, { receiverId: { in: candidateIds } }],
          },
          select: {
            requesterId: true,
            receiverId: true,
          },
        });

        candidateFriendships.forEach((friendship) => {
          if (candidateIdSet.has(friendship.requesterId) && friendIdSet.has(friendship.receiverId)) {
            mutualCounts.set(friendship.requesterId, (mutualCounts.get(friendship.requesterId) ?? 0) + 1);
          }

          if (candidateIdSet.has(friendship.receiverId) && friendIdSet.has(friendship.requesterId)) {
            mutualCounts.set(friendship.receiverId, (mutualCounts.get(friendship.receiverId) ?? 0) + 1);
          }
        });
      }

      const livePresenceByUserId = await getLivePresenceByUserIds(candidateIds);
      const items = users.map((candidate) => {
        const mutualFriends = mutualCounts.get(candidate.id) ?? 0;
        return {
          ...serializeViewerFacingUser(candidate, {
            isOnline: livePresenceByUserId.get(candidate.id),
          }),
          mutualFriends,
          reason: mutualFriends > 0 ? `${mutualFriends} mutual friends` : "Suggested for you",
        };
      });

      return {
        items: items.sort((left, right) => right.mutualFriends - left.mutualFriends),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );
};

export default friendsRoutes;
