import type { PrismaClient } from "@prisma/client";

export async function refreshCreatorRollup(prisma: PrismaClient, userId: string) {
  const recentCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const followers = await prisma.follow.count({
    where: {
      followingId: userId,
    },
  });
  const friends = await prisma.friendship.count({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: userId }, { receiverId: userId }],
    },
  });
  const posts = await prisma.post.count({
    where: {
      userId,
      isArchived: false,
    },
  });
  const reels = await prisma.reel.count({
    where: {
      userId,
    },
  });
  const updates = await prisma.update.count({
    where: {
      userId,
      expiresAt: {
        gt: new Date(),
      },
    },
  });
  const recentPostLikes = await prisma.postLike.count({
    where: {
      post: {
        userId,
      },
      createdAt: {
        gt: recentCutoff,
      },
    },
  });
  const recentPostComments = await prisma.postComment.count({
    where: {
      post: {
        userId,
      },
      createdAt: {
        gt: recentCutoff,
      },
    },
  });
  const recentReelLikes = await prisma.reelLike.count({
    where: {
      reel: {
        userId,
      },
      createdAt: {
        gt: recentCutoff,
      },
    },
  });
  const recentReelComments = await prisma.reelComment.count({
    where: {
      reel: {
        userId,
      },
      createdAt: {
        gt: recentCutoff,
      },
    },
  });

  const recentEngagements = recentPostLikes + recentPostComments + recentReelLikes + recentReelComments;
  const score =
    followers * 6 +
    friends * 3 +
    posts * 2 +
    reels * 4 +
    updates +
    recentEngagements * 5;

  return prisma.creatorRollup.upsert({
    where: { userId },
    update: {
      followerCount: followers,
      friendCount: friends,
      postCount: posts,
      reelCount: reels,
      updateCount: updates,
      recentEngagements,
      score,
      lastCalculatedAt: new Date(),
    },
    create: {
      userId,
      followerCount: followers,
      friendCount: friends,
      postCount: posts,
      reelCount: reels,
      updateCount: updates,
      recentEngagements,
      score,
    },
  });
}
