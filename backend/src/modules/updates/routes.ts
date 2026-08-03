import type { FastifyPluginAsync } from "fastify";
import { MediaPurpose, Prisma, PrivacyLevel } from "@prisma/client";
import { z } from "zod";
import { getOrSetJsonCache, invalidateJsonCachePrefix } from "../../lib/cache";
import { forbidden, notFound } from "../../lib/errors";
import { runIdempotentCreate } from "../../lib/idempotency";
import { cleanupOwnedMediaReferences } from "../../lib/media-cleanup";
import type { MediaDeliveryResolver } from "../../lib/media-delivery";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { enqueueFeedRollupJob } from "../../lib/queues";
import { createMediaDeliveryResolver } from "../../lib/media-delivery";
import { assertOwnedMediaReference } from "../../lib/media-reference";
import { getAcceptedFriendIds } from "../../lib/social";
import { relativeOrAbsoluteUrlSchema } from "../../lib/url";
import { assertCanViewContent, buildAccessibleContentWhere, buildUnblockedAuthorWhere } from "../../lib/visibility";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";

const createUpdateSchema = z.object({
  clientRequestId: z.string().min(1).max(120).optional(),
  mediaUrl: relativeOrAbsoluteUrlSchema,
  caption: z.string().max(500).optional(),
  visibility: z.nativeEnum(PrivacyLevel).default(PrivacyLevel.PUBLIC),
});

function serializeUpdate(
  update: any,
  resolveMedia: MediaDeliveryResolver = (url, _options) => ({
    mediaId: null,
    url: typeof url === "string" ? url : null,
    thumbnailUrl: null,
    mimeType: null,
  }),
) {
  const mediaDelivery = resolveMedia(update.mediaUrl, { preferStreaming: true });

  return {
    ...update,
    mediaUrl: mediaDelivery.url ?? update.mediaUrl,
    thumbnailUrl: mediaDelivery.thumbnailUrl,
    mediaType:
      mediaDelivery.mimeType?.toLowerCase().startsWith("video/") || /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i.test(update.mediaUrl)
        ? "VIDEO"
        : "IMAGE",
    viewed: update.views.length > 0,
    viewsCount: update._count.views,
  };
}

function getUpdateSelect(viewerId: string) {
  return {
    id: true,
    mediaUrl: true,
    caption: true,
    visibility: true,
    createdAt: true,
    expiresAt: true,
    user: {
      select: {
        id: true,
        username: true,
        profilePictureUrl: true,
      },
    },
    views: {
      where: { viewerId },
      select: { viewerId: true },
    },
    _count: {
      select: {
        views: true,
      },
    },
  };
}

async function emitUpdateEventToAudience(
  fastify: Parameters<FastifyPluginAsync>[0],
  authorId: string,
  visibility: PrivacyLevel,
  eventName: "update_published" | "update_deleted",
  payload: unknown,
) {
  const [friendIds, followerRows] = await Promise.all([
    getAcceptedFriendIds(fastify.prisma, authorId),
    fastify.prisma.follow.findMany({
      where: {
        followingId: authorId,
      },
      select: {
        followerId: true,
      },
    }),
  ]);

  const audience =
    visibility === PrivacyLevel.PRIVATE
      ? new Set([authorId])
      : visibility === PrivacyLevel.FRIENDS_ONLY
        ? new Set([authorId, ...friendIds])
        : new Set([authorId, ...friendIds, ...followerRows.map((row) => row.followerId)]);
  audience.forEach((userId) => {
    fastify.io.to(`user:${userId}`).emit(eventName, payload);
  });
}

async function ensureAccessibleUpdate(
  fastify: Parameters<FastifyPluginAsync>[0],
  updateId: string,
  viewerId: string,
) {
  const update = await fastify.prisma.update.findUnique({
    where: { id: updateId },
    select: {
      id: true,
      userId: true,
      visibility: true,
      expiresAt: true,
    },
  });

  if (!update) {
    throw notFound("Update not found.");
  }

  if (update.expiresAt <= new Date()) {
    throw notFound("Update not found.");
  }

  await assertCanViewContent(fastify.prisma, {
    viewerId,
    ownerId: update.userId,
    visibility: update.visibility,
    entityLabel: "Update",
  });

  return update;
}

const updatesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/updates",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = createUpdateSchema.parse(request.body);
      const userId = request.authUser!.sub;
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        "social.statuses",
        "Status publishing is temporarily unavailable.",
      );
      const findExistingUpdate = () =>
        fastify.prisma.update.findUnique({
          where: {
            userId_clientRequestId: {
              userId,
              clientRequestId: body.clientRequestId!,
            },
          },
          select: getUpdateSelect(userId),
        });
      if (body.clientRequestId) {
        const existing = await findExistingUpdate();
        if (existing) {
          const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [existing.mediaUrl]);
          return {
            update: serializeUpdate(existing, resolveMedia),
          };
        }
      }
      const media = await assertOwnedMediaReference(fastify.prisma, {
        ownerId: userId,
        url: body.mediaUrl,
        label: "status update",
        allowedPurposes: [MediaPurpose.UPDATE],
        allowedMimePrefixes: ["image/", "video/"],
      });
      const createUpdate = () =>
        fastify.prisma.update.create({
          data: {
            userId,
            clientRequestId: body.clientRequestId,
            mediaUrl: media.publicUrl,
            caption: body.caption,
            visibility: body.visibility,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
          select: getUpdateSelect(userId),
        });
      const result = body.clientRequestId
        ? await runIdempotentCreate({
            create: createUpdate,
            findExisting: findExistingUpdate,
          })
        : {
            value: await createUpdate(),
            created: true,
          };
      const update = result.value;
      if (!result.created) {
        const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [update.mediaUrl]);
        return {
          update: serializeUpdate(update, resolveMedia),
        };
      }

      await enqueueFeedRollupJob(userId);
      await invalidateJsonCachePrefix("updates-feed");
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [update.mediaUrl]);
      const payload = serializeUpdate(update, resolveMedia);
      await emitUpdateEventToAudience(fastify, userId, body.visibility, "update_published", payload);

      return {
        update: payload,
      };
    },
  );

  fastify.get(
    "/updates/feed",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const viewerId = request.authUser!.sub;
      return getOrSetJsonCache("updates-feed", JSON.stringify({ viewerId, page, limit }), 15, async () => {
        const [friendIds, followingRows] = await Promise.all([
          getAcceptedFriendIds(fastify.prisma, viewerId),
          fastify.prisma.follow.findMany({
            where: { followerId: viewerId },
            select: { followingId: true },
          }),
        ]);
        const followingIds = followingRows.map((row) => row.followingId);
        const where: Prisma.UpdateWhereInput = {
          expiresAt: {
            gt: new Date(),
          },
          ...buildUnblockedAuthorWhere({ viewerId }),
          ...buildAccessibleContentWhere({
            viewerId,
            friendIds,
            followingIds,
          }),
        };

        const [items, total] = await Promise.all([
          fastify.prisma.update.findMany({
            where,
            select: getUpdateSelect(viewerId),
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
          }),
          fastify.prisma.update.count({ where }),
        ]);
        const resolveMedia = await createMediaDeliveryResolver(
          fastify.prisma,
          items.map((item) => item.mediaUrl),
        );

        return {
          items: items.map((item) => serializeUpdate(item, resolveMedia)),
          meta: buildPaginationMeta(total, page, limit),
        };
      });
    },
  );

  fastify.post(
    "/updates/view",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = z.object({ updateId: z.string().uuid() }).parse(request.body);
      await ensureAccessibleUpdate(fastify, body.updateId, request.authUser!.sub);
      await fastify.prisma.updateView.upsert({
        where: {
          updateId_viewerId: {
            updateId: body.updateId,
            viewerId: request.authUser!.sub,
          },
        },
        update: {
          viewedAt: new Date(),
        },
        create: {
          updateId: body.updateId,
          viewerId: request.authUser!.sub,
        },
      });
      await invalidateJsonCachePrefix("updates-feed");

      return { success: true };
    },
  );

  fastify.get(
    "/updates/:id/views",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const viewerId = request.authUser!.sub;
      const update = await fastify.prisma.update.findUnique({
        where: { id: params.id },
        select: {
          id: true,
          userId: true,
          views: {
            orderBy: {
              viewedAt: "desc",
            },
            include: {
              viewer: {
                select: {
                  id: true,
                  username: true,
                  profilePictureUrl: true,
                },
              },
            },
          },
        },
      });

      if (!update) {
        throw notFound("Update not found.");
      }

      if (update.userId !== viewerId) {
        throw forbidden("You can only inspect views for your own updates.");
      }

      return {
        items: update.views.map((entry) => ({
          viewedAt: entry.viewedAt,
          viewer: entry.viewer,
        })),
      };
    },
  );

  fastify.delete(
    "/updates/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const update = await fastify.prisma.update.findUnique({
        where: { id: params.id },
        select: { id: true, userId: true, mediaUrl: true, visibility: true },
      });

      if (!update) {
        throw notFound("Update not found.");
      }

      if (update.userId !== userId) {
        throw forbidden("You can only delete your own updates.");
      }

      await fastify.prisma.update.delete({
        where: { id: params.id },
      });
      const cleanup = await cleanupOwnedMediaReferences(fastify.prisma, {
        ownerId: update.userId,
        purpose: MediaPurpose.UPDATE,
        urls: [update.mediaUrl],
      });
      cleanup.failures.forEach((failure) => {
        fastify.log.warn(
          {
            error: failure.error,
            mediaId: failure.mediaId,
            updateId: update.id,
          },
          "Unable to delete status media object during status deletion.",
        );
      });
      await invalidateJsonCachePrefix("updates-feed");
      await emitUpdateEventToAudience(fastify, update.userId, update.visibility, "update_deleted", {
        updateId: params.id,
      });

      return { success: true };
    },
  );
};

export default updatesRoutes;
