import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { notFound } from "../../lib/errors";
import { createMediaDeliveryResolver } from "../../lib/media-delivery";

const publicIdSchema = z.object({ id: z.string().uuid() });

const publicPostSelect = {
  id: true,
  caption: true,
  mediaUrl: true,
  mediaType: true,
  visibility: true,
  shareCount: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      username: true,
      profilePictureUrl: true,
    },
  },
  mediaItems: {
    orderBy: { position: "asc" as const },
    select: {
      id: true,
      mediaUrl: true,
      mediaType: true,
      position: true,
    },
  },
  _count: {
    select: {
      likes: true,
      comments: true,
      reposts: true,
    },
  },
} as const;

const publicReelSelect = {
  id: true,
  videoUrl: true,
  caption: true,
  music: true,
  visibility: true,
  views: true,
  shareCount: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      username: true,
      profilePictureUrl: true,
    },
  },
  _count: {
    select: {
      likes: true,
      comments: true,
      reposts: true,
    },
  },
} as const;

const publicContentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/public/posts/:id", async (request) => {
    const { id } = publicIdSchema.parse(request.params);
    const post = await fastify.prisma.post.findFirst({
      where: {
        id,
        isArchived: false,
        visibility: "PUBLIC",
        user: { status: "ACTIVE" },
      },
      select: publicPostSelect,
    });

    if (!post) {
      throw notFound("This post is unavailable.");
    }

    const legacyMedia =
      post.mediaItems.length === 0 && post.mediaUrl && post.mediaType !== "TEXT"
        ? [
            {
              id: `legacy-${post.id}`,
              mediaUrl: post.mediaUrl,
              mediaType: post.mediaType,
              position: 0,
            },
          ]
        : post.mediaItems;
    const resolveMedia = await createMediaDeliveryResolver(
      fastify.prisma,
      legacyMedia.map((item) => item.mediaUrl),
    );

    return {
      post: {
        id: post.id,
        caption: post.caption,
        visibility: post.visibility,
        shareCount: post.shareCount,
        likesCount: post._count.likes,
        commentsCount: post._count.comments,
        repostsCount: post._count.reposts,
        createdAt: post.createdAt,
        user: post.user,
        media: legacyMedia
          .filter((item) => item.mediaType !== "TEXT")
          .map((item) => {
            const delivered = resolveMedia(item.mediaUrl, {
              preferStreaming: item.mediaType === "VIDEO",
            });
            return {
              id: item.id,
              url: delivered.url ?? item.mediaUrl,
              thumbnailUrl: delivered.thumbnailUrl,
              type: item.mediaType === "VIDEO" ? ("VIDEO" as const) : ("IMAGE" as const),
              position: item.position,
              mimeType: delivered.mimeType,
            };
          }),
      },
    };
  });

  fastify.get("/public/reels/:id", async (request) => {
    const { id } = publicIdSchema.parse(request.params);
    const reel = await fastify.prisma.reel.findFirst({
      where: {
        id,
        visibility: "PUBLIC",
        user: { status: "ACTIVE" },
      },
      select: publicReelSelect,
    });

    if (!reel) {
      throw notFound("This reel is unavailable.");
    }

    const resolveMedia = await createMediaDeliveryResolver(fastify.prisma, [reel.videoUrl]);
    const video = resolveMedia(reel.videoUrl, { preferStreaming: true });

    return {
      reel: {
        id: reel.id,
        videoUrl: video.url ?? reel.videoUrl,
        thumbnailUrl: video.thumbnailUrl,
        mimeType: video.mimeType,
        caption: reel.caption,
        music: reel.music,
        visibility: reel.visibility,
        views: reel.views,
        shareCount: reel.shareCount,
        likesCount: reel._count.likes,
        commentsCount: reel._count.comments,
        repostsCount: reel._count.reposts,
        createdAt: reel.createdAt,
        user: reel.user,
      },
    };
  });
};

export default publicContentRoutes;
