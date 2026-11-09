import { MediaPurpose, UserRole, type MediaObject, type PrismaClient, type PrivacyLevel } from "@prisma/client";
import { getMediaUrlLookupVariants } from "./media-delivery";
import { hasBlockBetween } from "./social";
import { assertCanViewContent } from "./visibility";

type AuthorizableMediaObject = Pick<
  MediaObject,
  "id" | "ownerId" | "purpose" | "publicUrl" | "thumbnailUrl" | "streamingUrl"
>;

function getMediaReferenceVariants(media: AuthorizableMediaObject) {
  return Array.from(
    new Set([
      ...getMediaUrlLookupVariants(media.publicUrl),
      ...getMediaUrlLookupVariants(media.thumbnailUrl),
      ...getMediaUrlLookupVariants(media.streamingUrl),
    ]),
  );
}

function getVisibilityCutoff(member: { clearedAt?: Date | null; deletedAt?: Date | null } | null | undefined) {
  const clearedAt = member?.clearedAt ?? null;
  const deletedAt = member?.deletedAt ?? null;

  if (clearedAt && deletedAt) {
    return clearedAt > deletedAt ? clearedAt : deletedAt;
  }

  return clearedAt ?? deletedAt;
}

async function canViewContentByVisibility(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    ownerId: string;
    visibility: PrivacyLevel;
  },
) {
  try {
    await assertCanViewContent(prisma, {
      viewerId: input.viewerId,
      ownerId: input.ownerId,
      visibility: input.visibility,
      entityLabel: "Media",
    });
    return true;
  } catch {
    return false;
  }
}

async function canViewProfileMedia(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    ownerId: string;
  },
) {
  if (input.viewerId === input.ownerId) {
    return true;
  }

  return !(await hasBlockBetween(prisma, input.viewerId, input.ownerId));
}

async function canViewDocumentMedia(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    media: AuthorizableMediaObject;
    urlVariants: string[];
  },
) {
  const viewer = await prisma.user.findUnique({
    where: { id: input.viewerId },
    select: { role: true },
  });

  if (viewer?.role === UserRole.ADMIN || viewer?.role === UserRole.MODERATOR) {
    return true;
  }

  const document = await prisma.verificationApplicationDocument.findFirst({
    where: {
      OR: [
        { mediaObjectId: input.media.id },
        {
          url: {
            in: input.urlVariants,
          },
        },
      ],
      application: {
        userId: input.viewerId,
      },
    },
    select: {
      id: true,
    },
  });

  return Boolean(document);
}

async function canViewChatMedia(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    urlVariants: string[];
  },
) {
  const messages = await prisma.message.findMany({
    where: {
      mediaUrl: {
        in: input.urlVariants,
      },
      isDeleted: false,
      hiddenBy: {
        none: {
          userId: input.viewerId,
        },
      },
      OR: [
        {
          expiresAt: null,
        },
        {
          expiresAt: {
            gt: new Date(),
          },
        },
      ],
      chat: {
        members: {
          some: {
            userId: input.viewerId,
          },
        },
      },
    },
    select: {
      createdAt: true,
      chat: {
        select: {
          members: {
            where: {
              userId: input.viewerId,
            },
            select: {
              clearedAt: true,
              deletedAt: true,
            },
            take: 1,
          },
        },
      },
    },
    take: 20,
  });

  return messages.some((message) => {
    const member = message.chat.members[0];
    const cutoff = getVisibilityCutoff(member);
    return !cutoff || message.createdAt > cutoff;
  });
}

async function canViewPostMedia(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    urlVariants: string[];
  },
) {
  const posts = await prisma.post.findMany({
    where: {
      isArchived: false,
      OR: [
        {
          mediaUrl: {
            in: input.urlVariants,
          },
        },
        {
          mediaItems: {
            some: {
              mediaUrl: {
                in: input.urlVariants,
              },
            },
          },
        },
      ],
    },
    select: {
      userId: true,
      visibility: true,
    },
    take: 20,
  });

  for (const post of posts) {
    if (await canViewContentByVisibility(prisma, { viewerId: input.viewerId, ownerId: post.userId, visibility: post.visibility })) {
      return true;
    }
  }

  return false;
}

async function canViewReelMedia(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    urlVariants: string[];
  },
) {
  const reels = await prisma.reel.findMany({
    where: {
      videoUrl: {
        in: input.urlVariants,
      },
    },
    select: {
      userId: true,
      visibility: true,
    },
    take: 20,
  });

  for (const reel of reels) {
    if (await canViewContentByVisibility(prisma, { viewerId: input.viewerId, ownerId: reel.userId, visibility: reel.visibility })) {
      return true;
    }
  }

  return false;
}

async function canViewUpdateMedia(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    urlVariants: string[];
  },
) {
  const updates = await prisma.update.findMany({
    where: {
      mediaUrl: {
        in: input.urlVariants,
      },
      expiresAt: {
        gt: new Date(),
      },
    },
    select: {
      userId: true,
      visibility: true,
    },
    take: 20,
  });

  for (const update of updates) {
    if (await canViewContentByVisibility(prisma, { viewerId: input.viewerId, ownerId: update.userId, visibility: update.visibility })) {
      return true;
    }
  }

  return false;
}

export async function canAccessMediaObject(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    media: AuthorizableMediaObject;
  },
) {
  if (input.viewerId === input.media.ownerId) {
    return true;
  }

  const urlVariants = getMediaReferenceVariants(input.media);
  if (urlVariants.length === 0) {
    return false;
  }

  switch (input.media.purpose) {
    case MediaPurpose.PROFILE:
    case MediaPurpose.COVER:
      return canViewProfileMedia(prisma, { viewerId: input.viewerId, ownerId: input.media.ownerId });
    case MediaPurpose.POST:
      return canViewPostMedia(prisma, { viewerId: input.viewerId, urlVariants });
    case MediaPurpose.REEL:
      return canViewReelMedia(prisma, { viewerId: input.viewerId, urlVariants });
    case MediaPurpose.UPDATE:
      return canViewUpdateMedia(prisma, { viewerId: input.viewerId, urlVariants });
    case MediaPurpose.CHAT:
      return canViewChatMedia(prisma, { viewerId: input.viewerId, urlVariants });
    case MediaPurpose.DOCUMENT:
      return canViewDocumentMedia(prisma, { viewerId: input.viewerId, media: input.media, urlVariants });
    case MediaPurpose.OTHER:
      return false;
  }
}

/**
 * Public share links must render their media before the visitor has an account.
 * Only media attached to a PUBLIC post or reel from an active author is exposed.
 */
export async function canAccessMediaObjectAnonymously(
  prisma: PrismaClient,
  input: {
    media: AuthorizableMediaObject;
  },
) {
  const urlVariants = getMediaReferenceVariants(input.media);
  if (urlVariants.length === 0) {
    return false;
  }

  switch (input.media.purpose) {
    case MediaPurpose.POST: {
      const post = await prisma.post.findFirst({
        where: {
          isArchived: false,
          visibility: "PUBLIC",
          user: { status: "ACTIVE" },
          OR: [
            { mediaUrl: { in: urlVariants } },
            {
              mediaItems: {
                some: {
                  mediaUrl: { in: urlVariants },
                },
              },
            },
          ],
        },
        select: { id: true },
      });
      return Boolean(post);
    }
    case MediaPurpose.REEL: {
      const reel = await prisma.reel.findFirst({
        where: {
          visibility: "PUBLIC",
          user: { status: "ACTIVE" },
          videoUrl: { in: urlVariants },
        },
        select: { id: true },
      });
      return Boolean(reel);
    }
    default:
      return false;
  }
}
