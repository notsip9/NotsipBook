import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { badRequest } from "../../lib/errors";
import { writeAuditLogSafe } from "../../lib/audit-log";

const blockSchema = z.object({
  userId: z.string().uuid(),
});

const reportSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().min(3).max(120),
  details: z.string().max(1000).optional(),
});

const moderationWriteRateLimit = {
  max: 30,
  timeWindow: "1 minute",
} as const;

const moderationRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/moderation/block",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: moderationWriteRateLimit,
      },
    },
    async (request) => {
      const body = blockSchema.parse(request.body);
      const blockerId = request.authUser!.sub;

      if (blockerId === body.userId) {
        throw badRequest("You cannot block yourself.");
      }

      const block = await fastify.prisma.block.upsert({
        where: {
          blockerId_blockedId: {
            blockerId,
            blockedId: body.userId,
          },
        },
        update: {},
        create: {
          blockerId,
          blockedId: body.userId,
        },
      });

      await fastify.prisma.$transaction([
        fastify.prisma.follow.deleteMany({
          where: {
            OR: [
              { followerId: blockerId, followingId: body.userId },
              { followerId: body.userId, followingId: blockerId },
            ],
          },
        }),
        fastify.prisma.friendship.deleteMany({
          where: {
            OR: [
              { requesterId: blockerId, receiverId: body.userId },
              { requesterId: body.userId, receiverId: blockerId },
            ],
          },
        }),
      ]);

      await writeAuditLogSafe(fastify, {
        request,
        actorId: blockerId,
        targetUserId: body.userId,
        action: "moderation.block.created",
        entityType: "block",
        entityId: block.id,
        metadata: {
          relationshipCleanupRequested: true,
        },
      });

      return { block };
    },
  );

  fastify.delete(
    "/moderation/block",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: moderationWriteRateLimit,
      },
    },
    async (request) => {
      const body = blockSchema.parse(request.body);
      const deleted = await fastify.prisma.block.deleteMany({
        where: {
          blockerId: request.authUser!.sub,
          blockedId: body.userId,
        },
      });

      await writeAuditLogSafe(fastify, {
        request,
        actorId: request.authUser!.sub,
        targetUserId: body.userId,
        action: "moderation.block.removed",
        entityType: "block",
        metadata: {
          deletedCount: deleted.count,
        },
      });

      return { success: true };
    },
  );

  fastify.post(
    "/moderation/report",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: moderationWriteRateLimit,
      },
    },
    async (request) => {
      const body = reportSchema.parse(request.body);

      if (body.userId === request.authUser!.sub) {
        throw badRequest("You cannot report yourself.");
      }

      const report = await fastify.prisma.report.create({
        data: {
          reporterId: request.authUser!.sub,
          reportedId: body.userId,
          reason: body.reason,
          details: body.details,
        },
      });

      await writeAuditLogSafe(fastify, {
        request,
        actorId: request.authUser!.sub,
        targetUserId: body.userId,
        action: "moderation.report.created",
        entityType: "report",
        entityId: report.id,
        metadata: {
          reason: body.reason,
          detailsProvided: Boolean(body.details?.trim()),
        },
      });

      return { report };
    },
  );
};

export default moderationRoutes;
