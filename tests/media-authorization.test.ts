import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MediaPurpose, PrivacyLevel, UserRole, type PrismaClient } from "@prisma/client";
import { canAccessMediaObject, canAccessMediaObjectAnonymously } from "../backend/src/lib/media-authorization";

const baseMedia = {
  id: "media-1",
  ownerId: "owner-1",
  purpose: MediaPurpose.POST,
  publicUrl: "/storage/notsipbook/media-1.jpg",
  thumbnailUrl: null,
  streamingUrl: null,
};

describe("media object authorization", () => {
  it("allows media owners without extra relationship checks", async () => {
    const allowed = await canAccessMediaObject({} as PrismaClient, {
      viewerId: baseMedia.ownerId,
      media: baseMedia,
    });

    assert.equal(allowed, true);
  });

  it("keeps verification documents limited to the applicant and reviewers", async () => {
    const documentMedia = {
      ...baseMedia,
      purpose: MediaPurpose.DOCUMENT,
      publicUrl: "/storage/notsipbook/license.pdf",
    };
    const strangerPrisma = {
      user: {
        findUnique: async () => ({ role: UserRole.USER }),
      },
      verificationApplicationDocument: {
        findFirst: async () => null,
      },
    } as unknown as PrismaClient;
    const reviewerPrisma = {
      user: {
        findUnique: async () => ({ role: UserRole.MODERATOR }),
      },
      verificationApplicationDocument: {
        findFirst: async () => null,
      },
    } as unknown as PrismaClient;

    assert.equal(
      await canAccessMediaObject(strangerPrisma, {
        viewerId: "stranger-1",
        media: documentMedia,
      }),
      false,
    );
    assert.equal(
      await canAccessMediaObject(reviewerPrisma, {
        viewerId: "reviewer-1",
        media: documentMedia,
      }),
      true,
    );
  });

  it("allows chat media only while the message is visible to the chat member", async () => {
    const chatMedia = {
      ...baseMedia,
      purpose: MediaPurpose.CHAT,
      publicUrl: "/storage/notsipbook/chat-image.jpg",
    };
    const memberPrisma = {
      message: {
        findMany: async () => [
          {
            createdAt: new Date("2026-07-13T10:00:00.000Z"),
            chat: {
              members: [{ clearedAt: null, deletedAt: null }],
            },
          },
        ],
      },
    } as unknown as PrismaClient;
    const clearedPrisma = {
      message: {
        findMany: async () => [
          {
            createdAt: new Date("2026-07-13T09:00:00.000Z"),
            chat: {
              members: [{ clearedAt: new Date("2026-07-13T10:00:00.000Z"), deletedAt: null }],
            },
          },
        ],
      },
    } as unknown as PrismaClient;

    assert.equal(
      await canAccessMediaObject(memberPrisma, {
        viewerId: "member-1",
        media: chatMedia,
      }),
      true,
    );
    assert.equal(
      await canAccessMediaObject(clearedPrisma, {
        viewerId: "member-1",
        media: chatMedia,
      }),
      false,
    );
  });

  it("honors post visibility for media delivery", async () => {
    const postMedia = {
      ...baseMedia,
      purpose: MediaPurpose.POST,
    };
    const publicPostPrisma = {
      post: {
        findMany: async () => [{ userId: "author-1", visibility: PrivacyLevel.PUBLIC }],
      },
      block: {
        findFirst: async () => null,
      },
    } as unknown as PrismaClient;
    const privatePostPrisma = {
      post: {
        findMany: async () => [{ userId: "author-1", visibility: PrivacyLevel.PRIVATE }],
      },
      block: {
        findFirst: async () => null,
      },
    } as unknown as PrismaClient;

    assert.equal(
      await canAccessMediaObject(publicPostPrisma, {
        viewerId: "viewer-1",
        media: postMedia,
      }),
      true,
    );
    assert.equal(
      await canAccessMediaObject(privatePostPrisma, {
        viewerId: "viewer-1",
        media: postMedia,
      }),
      false,
    );
  });

  it("authorizes media referenced by an ordered multi-image post", async () => {
    let capturedWhere: unknown = null;
    const multiImagePostPrisma = {
      post: {
        findMany: async (args: { where: unknown }) => {
          capturedWhere = args.where;
          return [{ userId: "author-1", visibility: PrivacyLevel.PUBLIC }];
        },
      },
      block: {
        findFirst: async () => null,
      },
    } as unknown as PrismaClient;

    assert.equal(
      await canAccessMediaObject(multiImagePostPrisma, {
        viewerId: "viewer-1",
        media: {
          ...baseMedia,
          publicUrl: "/storage/notsipbook/gallery-second.jpg",
        },
      }),
      true,
    );
    const where = capturedWhere as {
      isArchived: boolean;
      OR: [
        { mediaUrl: { in: string[] } },
        { mediaItems: { some: { mediaUrl: { in: string[] } } } },
      ];
    };
    assert.equal(where.isArchived, false);
    assert.ok(where.OR[0].mediaUrl.in.includes("/storage/notsipbook/gallery-second.jpg"));
    assert.ok(
      where.OR[1].mediaItems.some.mediaUrl.in.includes(
        "/storage/notsipbook/gallery-second.jpg",
      ),
    );
    assert.deepEqual(
      where.OR[1].mediaItems.some.mediaUrl.in,
      where.OR[0].mediaUrl.in,
    );
  });

  it("lets anonymous visitors load media attached to a public post", async () => {
    let capturedWhere: Record<string, unknown> | null = null;
    const publicPostPrisma = {
      post: {
        findFirst: async (args: { where: Record<string, unknown> }) => {
          capturedWhere = args.where;
          return { id: "post-1" };
        },
      },
    } as unknown as PrismaClient;
    const missingPostPrisma = {
      post: {
        findFirst: async () => null,
      },
    } as unknown as PrismaClient;

    assert.equal(
      await canAccessMediaObjectAnonymously(publicPostPrisma, { media: baseMedia }),
      true,
    );
    assert.equal(
      await canAccessMediaObjectAnonymously(missingPostPrisma, { media: baseMedia }),
      false,
    );

    const where = capturedWhere as {
      isArchived: boolean;
      visibility: string;
      user: { status: string };
      OR: Array<Record<string, unknown>>;
    };
    assert.equal(where.isArchived, false);
    assert.equal(where.visibility, "PUBLIC");
    assert.equal(where.user.status, "ACTIVE");
    assert.ok(Array.isArray(where.OR));
  });

  it("lets anonymous visitors load public reel video but not private or unrelated media", async () => {
    const publicReelPrisma = {
      reel: {
        findFirst: async () => ({ id: "reel-1" }),
      },
    } as unknown as PrismaClient;
    const privateReelPrisma = {
      reel: {
        findFirst: async () => null,
      },
    } as unknown as PrismaClient;

    assert.equal(
      await canAccessMediaObjectAnonymously(publicReelPrisma, {
        media: { ...baseMedia, purpose: MediaPurpose.REEL },
      }),
      true,
    );
    assert.equal(
      await canAccessMediaObjectAnonymously(privateReelPrisma, {
        media: { ...baseMedia, purpose: MediaPurpose.REEL },
      }),
      false,
    );
    assert.equal(
      await canAccessMediaObjectAnonymously(privateReelPrisma, {
        media: { ...baseMedia, purpose: MediaPurpose.CHAT },
      }),
      false,
    );
  });
});
