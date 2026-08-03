import type { FastifyPluginAsync } from "fastify";
import { ChatType, MediaPurpose, Prisma, PrivacyLevel } from "@prisma/client";
import { z } from "zod";
import { getOrSetJsonCache, invalidateJsonCachePrefix } from "../../lib/cache";
import { collectUniqueFeedItems, getRecencyScore as getWindowedRecencyScore, getStableJitter, rankAndMixFeed } from "../../lib/feed-ranking";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { deleteMediaObject, deleteMediaObjectsByPrefix } from "../../lib/media";
import type { MediaDeliveryResolver } from "../../lib/media-delivery";
import { createNotification } from "../../lib/notifications";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { enqueueFeedRollupJob } from "../../lib/queues";
import { createMediaDeliveryResolver } from "../../lib/media-delivery";
import { assertOwnedMediaReference } from "../../lib/media-reference";
import { getAcceptedFriendIds } from "../../lib/social";
import { relativeOrAbsoluteUrlSchema } from "../../lib/url";
import { assertCanViewContent, buildAccessibleContentWhere, buildUnblockedAuthorWhere } from "../../lib/visibility";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";

const createReelSchema = z.object({
  videoUrl: relativeOrAbsoluteUrlSchema,
  caption: z.string().max(2200),
  music: z.string().max(120).optional(),
  visibility: z.nativeEnum(PrivacyLevel).default(PrivacyLevel.PUBLIC),
});

const commentSchema = z.object({
  content: z.string().min(1).max(1000),
});

function getReelCommentSelect() {
  return {
    id: true,
    content: true,
    createdAt: true,
    updatedAt: true,
    user: {
      select: {
        id: true,
        username: true,
        profilePictureUrl: true,
      },
    },
  };
}

function serializeReelComment(comment: any, viewerId?: string, reelOwnerId?: string) {
  const canDelete = Boolean(viewerId && (comment.user.id === viewerId || reelOwnerId === viewerId));

  return {
    id: comment.id,
    content: comment.content,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    user: comment.user,
    viewerContext: {
      canDelete,
    },
  };
}

function getReelSelect(viewerId: string, options: { includePreviewComments?: boolean } = {}) {
  return {
    id: true,
    videoUrl: true,
    caption: true,
    music: true,
    visibility: true,
    views: true,
    shareCount: true,
    createdAt: true,
    updatedAt: true,
    user: {
      select: {
        id: true,
        username: true,
        profilePictureUrl: true,
        followers: {
          where: {
            followerId: viewerId,
          },
          select: {
            followerId: true,
          },
          take: 1,
        },
      },
    },
    ...(options.includePreviewComments === false
      ? {}
      : {
          comments: {
            take: 3,
            orderBy: { createdAt: "asc" as const },
            select: getReelCommentSelect(),
          },
        }),
    likes: {
      where: { userId: viewerId },
      select: { userId: true },
    },
    bookmarks: {
      where: { userId: viewerId },
      select: { userId: true },
    },
    reposts: {
      where: { userId: viewerId },
      select: { userId: true },
    },
    _count: {
      select: {
        likes: true,
        comments: true,
        bookmarks: true,
        reposts: true,
      },
    },
  };
}

function serializeReel(
  reel: any,
  viewerId: string,
  resolveMedia: MediaDeliveryResolver = (url, _options) => ({
    mediaId: null,
    url: typeof url === "string" ? url : null,
    thumbnailUrl: null,
    mimeType: null,
  }),
) {
  const isFollowingAuthor = reel.user.followers.length > 0;
  const mediaDelivery = resolveMedia(reel.videoUrl, { preferStreaming: true });

  return {
    id: reel.id,
    videoUrl: mediaDelivery.url ?? reel.videoUrl,
    thumbnailUrl: mediaDelivery.thumbnailUrl,
    caption: reel.caption,
    music: reel.music,
    visibility: reel.visibility,
    views: reel.views,
    shareCount: reel.shareCount,
    createdAt: reel.createdAt,
    updatedAt: reel.updatedAt,
    user: {
      id: reel.user.id,
      username: reel.user.username,
      profilePictureUrl: reel.user.profilePictureUrl,
    },
    comments: (reel.comments ?? []).map((comment: any) => serializeReelComment(comment, viewerId, reel.user.id)),
    commentsCount: reel._count.comments,
    likesCount: reel._count.likes,
    bookmarksCount: reel._count.bookmarks,
    repostsCount: reel._count.reposts,
    liked: reel.likes.length > 0,
    bookmarked: reel.bookmarks.length > 0,
    reposted: reel.reposts.length > 0,
    viewerContext: {
      isFollowingAuthor: isFollowingAuthor && reel.user.id !== viewerId,
      isOwnAuthor: reel.user.id === viewerId,
    },
  };
}

function getRecencyScore(createdAt: Date) {
  return getWindowedRecencyScore(
    createdAt,
    [
      { maxAgeHours: 2, score: 35 },
      { maxAgeHours: 24, score: 24 },
      { maxAgeHours: 72, score: 14 },
      { maxAgeHours: 7 * 24, score: 8 },
    ],
    3,
  );
}

function scoreReelForViewer(
  reel: any,
  viewerId: string,
  followingIds: Set<string>,
  friendIds: Set<string>,
  messagedUserIds: Set<string>,
  likedAuthorIds: Set<string>,
) {
  const authorId = reel.user.id;
  const relationshipScore =
    (authorId === viewerId ? 55 : 0) +
    (followingIds.has(authorId) ? 45 : 0) +
    (friendIds.has(authorId) ? 30 : 0) +
    (messagedUserIds.has(authorId) ? 20 : 0) +
    (likedAuthorIds.has(authorId) ? 15 : 0);
  const engagementScore =
    Math.round(Math.sqrt(reel.views) * 3) +
    reel._count.likes * 2 +
    reel._count.comments * 4 +
    reel._count.reposts * 5 +
    reel.shareCount * 4;
  const jitterSeed = `${viewerId}:${reel.id}:${new Date().toISOString().slice(0, 13)}`;

  return getRecencyScore(reel.createdAt) + engagementScore + relationshipScore + getStableJitter(jitterSeed, 50);
}

async function getReelPayload(
  fastify: Parameters<FastifyPluginAsync>[0],
  reelId: string,
  viewerId: string,
) {
  return fastify.prisma.reel.findUniqueOrThrow({
    where: { id: reelId },
    select: getReelSelect(viewerId),
  });
}

async function ensureAccessibleReel(
  fastify: Parameters<FastifyPluginAsync>[0],
  reelId: string,
  viewerId: string,
) {
  const reel = await fastify.prisma.reel.findUnique({
    where: {
      id: reelId,
    },
    select: {
      id: true,
      userId: true,
      visibility: true,
    },
  });

  if (!reel) {
    throw notFound("Reel not found.");
  }

  await assertCanViewContent(fastify.prisma, {
    viewerId,
    ownerId: reel.userId,
    visibility: reel.visibility,
    entityLabel: "Reel",
  });

  return reel;
}

async function cleanupReelMedia(
  fastify: Parameters<FastifyPluginAsync>[0],
  reel: { videoUrl: string; userId: string },
) {
  const media = await fastify.prisma.mediaObject.findFirst({
    where: {
      ownerId: reel.userId,
      purpose: MediaPurpose.REEL,
      publicUrl: reel.videoUrl,
      deletedAt: null,
    },
    select: {
      id: true,
      ownerId: true,
      objectKey: true,
    },
  });

  if (!media) {
    return;
  }

  try {
    await deleteMediaObject(media.objectKey);
    await deleteMediaObjectsByPrefix(`derived/${media.ownerId}/${media.id}`);
    await fastify.prisma.mediaObject.update({
      where: { id: media.id },
      data: { deletedAt: new Date() },
    });
  } catch (error) {
    fastify.log.warn({ error, mediaId: media.id }, "Unable to delete reel media object during reel deletion.");
  }
}

const reelsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/reels",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = createReelSchema.parse(request.body);
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        "social.reels",
        "Reel publishing is temporarily unavailable.",
      );
      const media = await assertOwnedMediaReference(fastify.prisma, {
        ownerId: request.authUser!.sub,
        url: body.videoUrl,
        label: "reel",
        allowedPurposes: [MediaPurpose.REEL],
        allowedMimePrefixes: ["video/"],
      });
      const reel = await fastify.prisma.reel.create({
        data: {
          userId: request.authUser!.sub,
          videoUrl: media.publicUrl,
          caption: body.caption,
          music: body.music,
          visibility: body.visibility,
        },
      });
      await enqueueFeedRollupJob(request.authUser!.sub);
      await invalidateJsonCachePrefix("reels-feed");
      const payload = await getReelPayload(fastify, reel.id, request.authUser!.sub);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        reel: serializeReel(payload, request.authUser!.sub, resolveMedia),
      };
    },
  );

  fastify.get(
    "/reels/feed",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const viewerId = request.authUser!.sub;
      return getOrSetJsonCache("reels-feed", JSON.stringify({ viewerId, page, limit }), 20, async () => {
        const [friendIds, followingRows, messagedChats, likedReels] = await Promise.all([
          getAcceptedFriendIds(fastify.prisma, viewerId),
          fastify.prisma.follow.findMany({
            where: { followerId: viewerId },
            select: { followingId: true },
          }),
          fastify.prisma.chat.findMany({
            where: {
              type: ChatType.PRIVATE,
              members: {
                some: {
                  userId: viewerId,
                },
              },
            },
            select: {
              members: {
                select: {
                  userId: true,
                },
              },
            },
          }),
          fastify.prisma.reelLike.findMany({
            where: {
              userId: viewerId,
            },
            select: {
              reel: {
                select: {
                  userId: true,
                },
              },
            },
          }),
        ]);
        const followingIds = followingRows.map((row) => row.followingId);
        const friendIdSet = new Set(friendIds);
        const followingIdSet = new Set(followingIds);
        const messagedUserIds = new Set(
          messagedChats.flatMap((chat) => chat.members.map((member) => member.userId).filter((userId) => userId !== viewerId)),
        );
        const likedAuthorIds = new Set(likedReels.map((entry) => entry.reel.userId));

        const where: Prisma.ReelWhereInput = buildAccessibleContentWhere({
          viewerId,
          friendIds,
          followingIds,
        });
        Object.assign(where, buildUnblockedAuthorWhere({ viewerId }));

        const networkWhere: Prisma.ReelWhereInput = buildAccessibleContentWhere({
          viewerId,
          friendIds,
          followingIds,
          includePublicAudience: false,
        });
        Object.assign(networkWhere, buildUnblockedAuthorWhere({ viewerId }));
        const publicWhere: Prisma.ReelWhereInput = {
          visibility: PrivacyLevel.PUBLIC,
          ...buildUnblockedAuthorWhere({ viewerId }),
        };
        const candidateTake = Math.min(Math.max(skip + limit * 5, 32), 120);
        const [networkReels, recentPublicReels, trendingPublicReels, total] = await Promise.all([
          fastify.prisma.reel.findMany({
            where: networkWhere,
            select: getReelSelect(viewerId, { includePreviewComments: false }),
            orderBy: { createdAt: "desc" },
            take: candidateTake,
          }),
          fastify.prisma.reel.findMany({
            where: publicWhere,
            select: getReelSelect(viewerId, { includePreviewComments: false }),
            orderBy: { createdAt: "desc" },
            take: candidateTake,
          }),
          fastify.prisma.reel.findMany({
            where: publicWhere,
            select: getReelSelect(viewerId, { includePreviewComments: false }),
            orderBy: [{ views: "desc" }, { createdAt: "desc" }],
            take: candidateTake,
          }),
          fastify.prisma.reel.count({ where }),
        ]);
        const candidates = collectUniqueFeedItems(networkReels, recentPublicReels, trendingPublicReels);
        const rankedReels = rankAndMixFeed(
          candidates.map((reel) => ({
            item: reel,
            authorId: reel.user.id,
            score: scoreReelForViewer(reel, viewerId, followingIdSet, friendIdSet, messagedUserIds, likedAuthorIds),
            isNetworkAuthor:
              reel.user.id === viewerId ||
              followingIdSet.has(reel.user.id) ||
              friendIdSet.has(reel.user.id) ||
              messagedUserIds.has(reel.user.id) ||
              likedAuthorIds.has(reel.user.id),
          })),
          {
            networkBurst: 4,
          },
        );
        const pageItems = rankedReels.slice(skip, skip + limit);
        const resolveMedia = await createMediaDeliveryResolver(
          fastify.prisma,
          pageItems.map((reel) => reel.videoUrl),
        );

        return {
          items: pageItems.map((reel) => serializeReel(reel, viewerId, resolveMedia)),
          meta: buildPaginationMeta(total, page, limit),
        };
      });
    },
  );

  fastify.get(
    "/reels/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const viewerId = request.authUser!.sub;
      await ensureAccessibleReel(fastify, params.id, viewerId);
      const payload = await getReelPayload(fastify, params.id, viewerId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        reel: serializeReel(payload, viewerId, resolveMedia),
      };
    },
  );

  fastify.get(
    "/reels/:id/comments",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const reel = await ensureAccessibleReel(fastify, params.id, request.authUser!.sub);

      const [items, total] = await Promise.all([
        fastify.prisma.reelComment.findMany({
          where: {
            reelId: params.id,
          },
          select: getReelCommentSelect(),
          orderBy: { createdAt: "asc" },
          skip,
          take: limit,
        }),
        fastify.prisma.reelComment.count({
          where: {
            reelId: params.id,
          },
        }),
      ]);

      return {
        items: items.map((comment) => serializeReelComment(comment, request.authUser!.sub, reel.userId)),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.delete(
    "/reels/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const reel = await fastify.prisma.reel.findUnique({
        where: { id: params.id },
        select: {
          id: true,
          userId: true,
          videoUrl: true,
        },
      });

      if (!reel) {
        throw notFound("Reel not found.");
      }

      if (reel.userId !== userId) {
        throw forbidden("You can only delete reels you created.");
      }

      await fastify.prisma.reel.delete({
        where: { id: reel.id },
      });
      await cleanupReelMedia(fastify, reel);
      await enqueueFeedRollupJob(userId);
      await invalidateJsonCachePrefix("reels-feed");
      fastify.io.emit("reel_deleted", {
        reelId: reel.id,
      });

      return {
        deleted: true,
        reelId: reel.id,
      };
    },
  );

  fastify.post(
    "/reels/:id/comment",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = commentSchema.parse(request.body);
      const userId = request.authUser!.sub;
      await ensureAccessibleReel(fastify, params.id, userId);

      const comment = await fastify.prisma.reelComment.create({
        data: {
          reelId: params.id,
          userId,
          content: body.content.trim(),
        },
        include: {
          reel: {
            select: {
              userId: true,
            },
          },
          user: {
            select: {
              id: true,
              username: true,
              profilePictureUrl: true,
            },
          },
        },
      });

      if (comment.reel.userId !== userId) {
        await createNotification(fastify, {
          userId: comment.reel.userId,
          actorId: userId,
          type: "POST_COMMENT",
          data: { reelId: params.id, commentId: comment.id },
        });
        await enqueueFeedRollupJob(comment.reel.userId);
      }

      await enqueueFeedRollupJob(userId);
      await invalidateJsonCachePrefix("reels-feed");
      const payload = await getReelPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        comment: serializeReelComment(comment, userId, comment.reel.userId),
        reel: serializeReel(payload, userId, resolveMedia),
      };
    },
  );

  fastify.delete(
    "/reels/:id/comments/:commentId",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z
        .object({
          id: z.string().uuid(),
          commentId: z.string().uuid(),
        })
        .parse(request.params);
      const userId = request.authUser!.sub;
      const comment = await fastify.prisma.reelComment.findFirst({
        where: {
          id: params.commentId,
          reelId: params.id,
        },
        include: {
          reel: {
            select: {
              userId: true,
              visibility: true,
            },
          },
        },
      });

      if (!comment) {
        throw notFound("Comment not found.");
      }

      await assertCanViewContent(fastify.prisma, {
        viewerId: userId,
        ownerId: comment.reel.userId,
        visibility: comment.reel.visibility,
        entityLabel: "Reel",
      });

      if (comment.userId !== userId && comment.reel.userId !== userId) {
        throw forbidden("You cannot delete this comment.");
      }

      await fastify.prisma.reelComment.delete({
        where: { id: comment.id },
      });
      await enqueueFeedRollupJob(comment.reel.userId);
      if (comment.userId !== comment.reel.userId) {
        await enqueueFeedRollupJob(comment.userId);
      }
      await invalidateJsonCachePrefix("reels-feed");
      const payload = await getReelPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        commentId: comment.id,
        reel: serializeReel(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/reels/:id/like",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      await ensureAccessibleReel(fastify, params.id, userId);
      const existing = await fastify.prisma.reelLike.findUnique({
        where: {
          reelId_userId: {
            reelId: params.id,
            userId,
          },
        },
      });

      if (existing) {
        await fastify.prisma.reelLike.delete({
          where: {
            reelId_userId: {
              reelId: params.id,
              userId,
            },
          },
        });
      } else {
        const like = await fastify.prisma.reelLike.create({
          data: {
            reelId: params.id,
            userId,
          },
          include: {
            reel: {
              select: {
                userId: true,
              },
            },
          },
        });

        if (like.reel.userId !== userId) {
          await createNotification(fastify, {
            userId: like.reel.userId,
            actorId: userId,
            type: "POST_LIKE",
            data: { reelId: params.id },
          });
          await enqueueFeedRollupJob(like.reel.userId);
        }
      }

      await enqueueFeedRollupJob(userId);
      await invalidateJsonCachePrefix("reels-feed");
      const payload = await getReelPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        reel: serializeReel(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/reels/:id/bookmark",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      await ensureAccessibleReel(fastify, params.id, userId);

      const existing = await fastify.prisma.reelBookmark.findUnique({
        where: {
          reelId_userId: {
            reelId: params.id,
            userId,
          },
        },
      });

      if (existing) {
        await fastify.prisma.reelBookmark.delete({
          where: {
            reelId_userId: {
              reelId: params.id,
              userId,
            },
          },
        });
      } else {
        await fastify.prisma.reelBookmark.create({
          data: {
            reelId: params.id,
            userId,
          },
        });
      }

      await invalidateJsonCachePrefix("reels-feed");
      const payload = await getReelPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        reel: serializeReel(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/reels/:id/repost",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const reel = await ensureAccessibleReel(fastify, params.id, userId);

      if (reel.userId === userId) {
        throw badRequest("You cannot repost your own reel.");
      }

      const existing = await fastify.prisma.reelRepost.findUnique({
        where: {
          reelId_userId: {
            reelId: params.id,
            userId,
          },
        },
      });

      if (existing) {
        await fastify.prisma.reelRepost.delete({
          where: {
            reelId_userId: {
              reelId: params.id,
              userId,
            },
          },
        });
      } else {
        await fastify.prisma.reelRepost.create({
          data: {
            reelId: params.id,
            userId,
          },
        });
        await createNotification(fastify, {
          userId: reel.userId,
          actorId: userId,
          type: "SYSTEM",
          data: {
            kind: "reel_repost",
            reelId: params.id,
          },
        });
      }

      await Promise.all([enqueueFeedRollupJob(userId), enqueueFeedRollupJob(reel.userId)]);
      await invalidateJsonCachePrefix("reels-feed");
      const payload = await getReelPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        reposted: !existing,
        reel: serializeReel(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/reels/:id/share",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      await ensureAccessibleReel(fastify, params.id, userId);

      await fastify.prisma.reel.update({
        where: { id: params.id },
        data: {
          shareCount: {
            increment: 1,
          },
        },
      });
      await invalidateJsonCachePrefix("reels-feed");
      const payload = await getReelPayload(fastify, params.id, userId);
      await enqueueFeedRollupJob(payload.user.id);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.videoUrl]);

      return {
        reel: serializeReel(payload, userId, resolveMedia),
      };
    },
  );
};

export default reelsRoutes;
