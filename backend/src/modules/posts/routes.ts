import type { FastifyPluginAsync } from "fastify";
import { ChatType, MediaPurpose, PostMediaType, Prisma, PrivacyLevel } from "@prisma/client";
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

const createPostSchema = z
  .object({
    caption: z.string().max(2200).default(""),
    mediaUrl: relativeOrAbsoluteUrlSchema.nullable().optional(),
    mediaType: z.nativeEnum(PostMediaType).default(PostMediaType.TEXT),
    visibility: z.nativeEnum(PrivacyLevel).default(PrivacyLevel.PUBLIC),
  })
  .superRefine((value, ctx) => {
    if (value.mediaType !== PostMediaType.TEXT && !value.mediaUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Media URL is required for non-text posts.",
      });
    }
  });

const commentSchema = z.object({
  content: z.string().min(1).max(1000),
});

function getPostCommentSelect() {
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

function serializePostComment(comment: any, viewerId?: string, postOwnerId?: string) {
  const canDelete = Boolean(viewerId && (comment.user.id === viewerId || postOwnerId === viewerId));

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

function getPostSelect(viewerId: string, options: { includePreviewComments?: boolean } = {}) {
  return {
    id: true,
    caption: true,
    mediaUrl: true,
    mediaType: true,
    visibility: true,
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
    ...(options.includePreviewComments === false
      ? {}
      : {
          comments: {
            take: 3,
            orderBy: { createdAt: "asc" as const },
            select: getPostCommentSelect(),
          },
        }),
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

function serializePostForViewer(
  post: any,
  viewerId: string,
  resolveMedia: MediaDeliveryResolver = (url, _options) => ({
    mediaId: null,
    url: typeof url === "string" ? url : null,
    thumbnailUrl: null,
  }),
) {
  const isFollowingAuthor = post.user.followers.length > 0;
  const mediaDelivery =
    post.mediaUrl && post.mediaType === PostMediaType.VIDEO
      ? resolveMedia(post.mediaUrl, { preferStreaming: true })
      : resolveMedia(post.mediaUrl);

  return {
    id: post.id,
    caption: post.caption,
    mediaUrl: mediaDelivery.url,
    mediaThumbnailUrl: post.mediaType === PostMediaType.VIDEO ? mediaDelivery.thumbnailUrl : null,
    mediaType: post.mediaType,
    visibility: post.visibility,
    shareCount: post.shareCount,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    user: {
      id: post.user.id,
      username: post.user.username,
      profilePictureUrl: post.user.profilePictureUrl,
    },
    likesCount: post._count.likes,
    commentsCount: post._count.comments,
    bookmarksCount: post._count.bookmarks,
    repostsCount: post._count.reposts,
    liked: post.likes.length > 0,
    bookmarked: post.bookmarks.length > 0,
    reposted: post.reposts.length > 0,
    comments: (post.comments ?? []).map((comment: any) => serializePostComment(comment, viewerId, post.user.id)),
    viewerContext: {
      isFollowingAuthor: isFollowingAuthor && post.user.id !== viewerId,
      isOwnAuthor: post.user.id === viewerId,
    },
  };
}

function getRecencyScore(createdAt: Date) {
  return getWindowedRecencyScore(
    createdAt,
    [
      { maxAgeHours: 2, score: 50 },
      { maxAgeHours: 24, score: 30 },
      { maxAgeHours: 72, score: 18 },
      { maxAgeHours: 7 * 24, score: 10 },
    ],
    4,
  );
}

function scorePostForViewer(
  post: any,
  viewerId: string,
  followingIds: Set<string>,
  friendIds: Set<string>,
  messagedUserIds: Set<string>,
  likedAuthorIds: Set<string>,
) {
  const authorId = post.user.id;
  const relationshipScore =
    (authorId === viewerId ? 60 : 0) +
    (followingIds.has(authorId) ? 50 : 0) +
    (friendIds.has(authorId) ? 40 : 0) +
    (messagedUserIds.has(authorId) ? 30 : 0) +
    (likedAuthorIds.has(authorId) ? 20 : 0);
  const engagementScore =
    post._count.likes * 2 +
    post._count.comments * 4 +
    post.shareCount * 6 +
    post._count.bookmarks * 2 +
    post._count.reposts * 5;
  const jitterSeed = `${viewerId}:${post.id}:${new Date().toISOString().slice(0, 13)}`;

  return getRecencyScore(post.createdAt) + engagementScore + relationshipScore + getStableJitter(jitterSeed, 8);
}

async function getPostPayload(
  fastify: Parameters<FastifyPluginAsync>[0],
  postId: string,
  viewerId: string,
) {
  return fastify.prisma.post.findFirstOrThrow({
    where: { id: postId, isArchived: false },
    select: getPostSelect(viewerId),
  });
}

async function ensureAccessiblePost(
  fastify: Parameters<FastifyPluginAsync>[0],
  postId: string,
  viewerId: string,
) {
  const post = await fastify.prisma.post.findFirst({
    where: {
      id: postId,
      isArchived: false,
    },
    select: {
      id: true,
      userId: true,
      visibility: true,
    },
  });

  if (!post) {
    throw notFound("Post not found.");
  }

  await assertCanViewContent(fastify.prisma, {
    viewerId,
    ownerId: post.userId,
    visibility: post.visibility,
    entityLabel: "Post",
  });

  return post;
}

async function cleanupPostMedia(
  fastify: Parameters<FastifyPluginAsync>[0],
  post: { mediaUrl: string | null; userId: string },
) {
  if (!post.mediaUrl) {
    return;
  }

  const media = await fastify.prisma.mediaObject.findFirst({
    where: {
      ownerId: post.userId,
      purpose: MediaPurpose.POST,
      publicUrl: post.mediaUrl,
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
    fastify.log.warn({ error, mediaId: media.id }, "Unable to delete post media object during post deletion.");
  }
}

const postsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/posts",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = createPostSchema.parse(request.body);
      let mediaUrl = body.mediaUrl;

      if (body.mediaType !== PostMediaType.TEXT && body.mediaUrl) {
        const media = await assertOwnedMediaReference(fastify.prisma, {
          ownerId: request.authUser!.sub,
          url: body.mediaUrl,
          label: "post media",
          allowedPurposes: [MediaPurpose.POST],
          allowedMimePrefixes: [body.mediaType === PostMediaType.VIDEO ? "video/" : "image/"],
        });
        mediaUrl = media.publicUrl;
      }

      const post = await fastify.prisma.post.create({
        data: {
          userId: request.authUser!.sub,
          caption: body.caption,
          mediaUrl,
          mediaType: body.mediaType,
          visibility: body.visibility,
        },
      });
      await enqueueFeedRollupJob(request.authUser!.sub);
      await invalidateJsonCachePrefix("posts-feed");
      const payload = await getPostPayload(fastify, post.id, request.authUser!.sub);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);

      return {
        post: serializePostForViewer(payload, request.authUser!.sub, resolveMedia),
      };
    },
  );

  fastify.get(
    "/posts/feed",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const viewerId = request.authUser!.sub;
      return getOrSetJsonCache("posts-feed", JSON.stringify({ viewerId, page, limit }), 20, async () => {
        const [friendIds, followingRows, messagedChats, likedPosts] = await Promise.all([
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
          fastify.prisma.postLike.findMany({
            where: {
              userId: viewerId,
            },
            select: {
              post: {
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
        const likedAuthorIds = new Set(likedPosts.map((entry) => entry.post.userId));

        const where: Prisma.PostWhereInput = {
          isArchived: false,
          ...buildUnblockedAuthorWhere({ viewerId }),
          ...buildAccessibleContentWhere({
            viewerId,
            friendIds,
            followingIds,
          }),
        };

        const networkWhere: Prisma.PostWhereInput = {
          isArchived: false,
          ...buildUnblockedAuthorWhere({ viewerId }),
          ...buildAccessibleContentWhere({
            viewerId,
            friendIds,
            followingIds,
            includePublicAudience: false,
          }),
        };
        const publicWhere: Prisma.PostWhereInput = {
          isArchived: false,
          visibility: PrivacyLevel.PUBLIC,
          ...buildUnblockedAuthorWhere({ viewerId }),
        };
        const candidateTake = Math.min(Math.max(skip + limit * 4, 36), 120);
        const [networkPosts, recentPublicPosts, trendingPublicPosts, total] = await Promise.all([
          fastify.prisma.post.findMany({
            where: networkWhere,
            select: getPostSelect(viewerId, { includePreviewComments: false }),
            orderBy: { createdAt: "desc" },
            take: candidateTake,
          }),
          fastify.prisma.post.findMany({
            where: publicWhere,
            select: getPostSelect(viewerId, { includePreviewComments: false }),
            orderBy: { createdAt: "desc" },
            take: candidateTake,
          }),
          fastify.prisma.post.findMany({
            where: publicWhere,
            select: getPostSelect(viewerId, { includePreviewComments: false }),
            orderBy: [{ shareCount: "desc" }, { createdAt: "desc" }],
            take: candidateTake,
          }),
          fastify.prisma.post.count({ where }),
        ]);
        const candidates = collectUniqueFeedItems(networkPosts, recentPublicPosts, trendingPublicPosts);
        const rankedPosts = rankAndMixFeed(
          candidates.map((post) => ({
            item: post,
            authorId: post.user.id,
            score: scorePostForViewer(post, viewerId, followingIdSet, friendIdSet, messagedUserIds, likedAuthorIds),
            isNetworkAuthor:
              post.user.id === viewerId ||
              followingIdSet.has(post.user.id) ||
              friendIdSet.has(post.user.id) ||
              messagedUserIds.has(post.user.id) ||
              likedAuthorIds.has(post.user.id),
          })),
          {
            networkBurst: 4,
          },
        );
        const pageItems = rankedPosts.slice(skip, skip + limit);
        const resolveMedia = await createMediaDeliveryResolver(
          fastify.prisma,
          pageItems.map((post) => post.mediaUrl),
        );

        return {
          items: pageItems.map((post) => serializePostForViewer(post, viewerId, resolveMedia)),
          meta: buildPaginationMeta(total, page, limit),
        };
      });
    },
  );

  fastify.get(
    "/posts/:id/comments",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const post = await ensureAccessiblePost(fastify, params.id, request.authUser!.sub);

      const [items, total] = await Promise.all([
        fastify.prisma.postComment.findMany({
          where: {
            postId: params.id,
          },
          select: getPostCommentSelect(),
          orderBy: { createdAt: "asc" },
          skip,
          take: limit,
        }),
        fastify.prisma.postComment.count({
          where: {
            postId: params.id,
          },
        }),
      ]);

      return {
        items: items.map((comment) => serializePostComment(comment, request.authUser!.sub, post.userId)),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/posts/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      await ensureAccessiblePost(fastify, params.id, request.authUser!.sub);
      const payload = await getPostPayload(fastify, params.id, request.authUser!.sub);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);
      return {
        post: serializePostForViewer(payload, request.authUser!.sub, resolveMedia),
      };
    },
  );

  fastify.delete(
    "/posts/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const post = await fastify.prisma.post.findUnique({
        where: { id: params.id },
        select: {
          id: true,
          userId: true,
          mediaUrl: true,
        },
      });

      if (!post) {
        throw notFound("Post not found.");
      }

      if (post.userId !== userId) {
        throw forbidden("You can only delete posts you created.");
      }

      await fastify.prisma.post.delete({
        where: { id: post.id },
      });
      await cleanupPostMedia(fastify, post);
      await enqueueFeedRollupJob(userId);
      await invalidateJsonCachePrefix("posts-feed");
      fastify.io.emit("post_deleted", {
        postId: post.id,
      });

      return {
        deleted: true,
        postId: post.id,
      };
    },
  );

  fastify.post(
    "/posts/:id/like",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      await ensureAccessiblePost(fastify, params.id, userId);

      const existing = await fastify.prisma.postLike.findUnique({
        where: {
          postId_userId: {
            postId: params.id,
            userId,
          },
        },
      });

      if (existing) {
        await fastify.prisma.postLike.delete({
          where: {
            postId_userId: {
              postId: params.id,
              userId,
            },
          },
        });
      } else {
        const post = await fastify.prisma.postLike.create({
          data: {
            postId: params.id,
            userId,
          },
          include: {
            post: {
              select: {
                userId: true,
              },
            },
          },
        });

        if (post.post.userId !== userId) {
          await createNotification(fastify, {
            userId: post.post.userId,
            actorId: userId,
            type: "POST_LIKE",
            data: { postId: params.id },
          });
          await enqueueFeedRollupJob(post.post.userId);
        }
      }

      await enqueueFeedRollupJob(userId);
      await invalidateJsonCachePrefix("posts-feed");
      const payload = await getPostPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);

      return {
        post: serializePostForViewer(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/posts/:id/comment",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = commentSchema.parse(request.body);
      const userId = request.authUser!.sub;
      await ensureAccessiblePost(fastify, params.id, userId);

      const comment = await fastify.prisma.postComment.create({
        data: {
          postId: params.id,
          userId,
          content: body.content.trim(),
        },
        include: {
          post: {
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

      if (comment.post.userId !== userId) {
        await createNotification(fastify, {
          userId: comment.post.userId,
          actorId: userId,
          type: "POST_COMMENT",
          data: { postId: params.id, commentId: comment.id },
        });
        await enqueueFeedRollupJob(comment.post.userId);
      }

      await enqueueFeedRollupJob(userId);
      await invalidateJsonCachePrefix("posts-feed");
      const payload = await getPostPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);

      return {
        comment: serializePostComment(comment, userId, comment.post.userId),
        post: serializePostForViewer(payload, userId, resolveMedia),
      };
    },
  );

  fastify.delete(
    "/posts/:id/comments/:commentId",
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
      const comment = await fastify.prisma.postComment.findFirst({
        where: {
          id: params.commentId,
          postId: params.id,
          post: {
            isArchived: false,
          },
        },
        include: {
          post: {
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
        ownerId: comment.post.userId,
        visibility: comment.post.visibility,
        entityLabel: "Post",
      });

      if (comment.userId !== userId && comment.post.userId !== userId) {
        throw forbidden("You cannot delete this comment.");
      }

      await fastify.prisma.postComment.delete({
        where: { id: comment.id },
      });
      await enqueueFeedRollupJob(comment.post.userId);
      if (comment.userId !== comment.post.userId) {
        await enqueueFeedRollupJob(comment.userId);
      }
      await invalidateJsonCachePrefix("posts-feed");
      const payload = await getPostPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);

      return {
        commentId: comment.id,
        post: serializePostForViewer(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/posts/:id/bookmark",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      await ensureAccessiblePost(fastify, params.id, userId);

      const existing = await fastify.prisma.postBookmark.findUnique({
        where: {
          postId_userId: {
            postId: params.id,
            userId,
          },
        },
      });

      if (existing) {
        await fastify.prisma.postBookmark.delete({
          where: {
            postId_userId: {
              postId: params.id,
              userId,
            },
          },
        });
      } else {
        await fastify.prisma.postBookmark.create({
          data: {
            postId: params.id,
            userId,
          },
        });
      }
      await invalidateJsonCachePrefix("posts-feed");
      const payload = await getPostPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);

      return {
        post: serializePostForViewer(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/posts/:id/repost",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const post = await ensureAccessiblePost(fastify, params.id, userId);

      if (post.userId === userId) {
        throw badRequest("You cannot repost your own post.");
      }

      const existing = await fastify.prisma.postRepost.findUnique({
        where: {
          postId_userId: {
            postId: params.id,
            userId,
          },
        },
      });

      if (existing) {
        await fastify.prisma.postRepost.delete({
          where: {
            postId_userId: {
              postId: params.id,
              userId,
            },
          },
        });
      } else {
        await fastify.prisma.postRepost.create({
          data: {
            postId: params.id,
            userId,
          },
        });
        await createNotification(fastify, {
          userId: post.userId,
          actorId: userId,
          type: "SYSTEM",
          data: {
            kind: "post_repost",
            postId: params.id,
          },
        });
      }

      await Promise.all([enqueueFeedRollupJob(userId), enqueueFeedRollupJob(post.userId)]);
      await invalidateJsonCachePrefix("posts-feed");
      const payload = await getPostPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);

      return {
        reposted: !existing,
        post: serializePostForViewer(payload, userId, resolveMedia),
      };
    },
  );

  fastify.post(
    "/posts/:id/share",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      await ensureAccessiblePost(fastify, params.id, userId);

      await fastify.prisma.post.update({
        where: { id: params.id },
        data: {
          shareCount: {
            increment: 1,
          },
        },
      });
      const post = await fastify.prisma.post.findUnique({
        where: { id: params.id },
        select: { userId: true },
      });
      if (post) {
        await enqueueFeedRollupJob(post.userId);
      }
      await invalidateJsonCachePrefix("posts-feed");
      const payload = await getPostPayload(fastify, params.id, userId);
      const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [payload.mediaUrl]);

      return {
        post: serializePostForViewer(payload, userId, resolveMedia),
      };
    },
  );

  fastify.get(
    "/posts/bookmarks/me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const viewerId = request.authUser!.sub;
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
      const accessiblePostWhere: Prisma.PostWhereInput = {
        isArchived: false,
        ...buildUnblockedAuthorWhere({ viewerId }),
        ...buildAccessibleContentWhere({
          viewerId,
          friendIds,
          followingIds: followingRows.map((row) => row.followingId),
        }),
      };

      const [items, total] = await Promise.all([
        fastify.prisma.postBookmark.findMany({
          where: {
            userId: viewerId,
            post: accessiblePostWhere,
          },
          include: {
            post: {
              select: getPostSelect(viewerId),
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.postBookmark.count({
          where: {
            userId: viewerId,
            post: accessiblePostWhere,
          },
        }),
      ]);
      const resolveMedia = await createMediaDeliveryResolver(
        fastify.prisma,
        items.map((item) => item.post.mediaUrl),
      );

      return {
        items: items.map((item) => serializePostForViewer(item.post, viewerId, resolveMedia)),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );
};

export default postsRoutes;
