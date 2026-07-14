import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { createNotification } from "../../lib/notifications";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { enqueueFeedRollupJob } from "../../lib/queues";
import { hasBlockBetween } from "../../lib/social";
import { getLivePresenceByUserIds, serializeViewerFacingUser, viewerFacingUserSelect } from "../../lib/users";

const followBodySchema = z.object({
  userId: z.string().uuid(),
});

const followersRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/follow",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = followBodySchema.parse(request.body);
      const followerId = request.authUser!.sub;

      if (body.userId === followerId || (await hasBlockBetween(fastify.prisma, followerId, body.userId))) {
        return { success: false };
      }

      const follow = await fastify.prisma.follow.upsert({
        where: {
          followerId_followingId: {
            followerId,
            followingId: body.userId,
          },
        },
        update: {},
        create: {
          followerId,
          followingId: body.userId,
        },
      });

      await createNotification(fastify, {
        userId: body.userId,
        actorId: followerId,
        type: "FOLLOW",
        data: { followerId },
      });
      await enqueueFeedRollupJob(followerId);
      await enqueueFeedRollupJob(body.userId);

      fastify.io.to(`user:${followerId}`).emit("friends_updated", {
        userId: followerId,
        followingId: body.userId,
        following: true,
      });
      fastify.io.to(`user:${body.userId}`).emit("friends_updated", {
        userId: followerId,
        followingId: body.userId,
        following: true,
      });

      return { follow };
    },
  );

  fastify.delete(
    "/unfollow",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = followBodySchema.parse(request.body);
      await fastify.prisma.follow.deleteMany({
        where: {
          followerId: request.authUser!.sub,
          followingId: body.userId,
        },
      });
      await enqueueFeedRollupJob(request.authUser!.sub);
      await enqueueFeedRollupJob(body.userId);

      fastify.io.to(`user:${request.authUser!.sub}`).emit("friends_updated", {
        userId: request.authUser!.sub,
        followingId: body.userId,
        following: false,
      });
      fastify.io.to(`user:${body.userId}`).emit("friends_updated", {
        userId: request.authUser!.sub,
        followingId: body.userId,
        following: false,
      });

      return { success: true };
    },
  );

  fastify.get(
    "/followers",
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
      const targetUserId = query.userId ?? request.authUser!.sub;
      const { page, limit, skip } = getPagination(query);

      const [items, total] = await Promise.all([
        fastify.prisma.follow.findMany({
          where: { followingId: targetUserId },
          include: {
            follower: { select: viewerFacingUserSelect },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.follow.count({
          where: { followingId: targetUserId },
        }),
      ]);

      const livePresenceByUserId = await getLivePresenceByUserIds(items.map((entry) => entry.follower.id));

      return {
        items: items.map((entry) =>
          serializeViewerFacingUser(entry.follower, {
            isOnline: livePresenceByUserId.get(entry.follower.id),
          }),
        ),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/following",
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
      const targetUserId = query.userId ?? request.authUser!.sub;
      const { page, limit, skip } = getPagination(query);

      const [items, total] = await Promise.all([
        fastify.prisma.follow.findMany({
          where: { followerId: targetUserId },
          include: {
            following: { select: viewerFacingUserSelect },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.follow.count({
          where: { followerId: targetUserId },
        }),
      ]);

      const livePresenceByUserId = await getLivePresenceByUserIds(items.map((entry) => entry.following.id));

      return {
        items: items.map((entry) =>
          serializeViewerFacingUser(entry.following, {
            isOnline: livePresenceByUserId.get(entry.following.id),
          }),
        ),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );
};

export default followersRoutes;
