import type { PrismaClient } from "@prisma/client";
import { forbidden } from "./errors";

export async function getAcceptedFriendIds(prisma: PrismaClient, userId: string) {
  const friendships = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: userId }, { receiverId: userId }],
    },
    select: {
      requesterId: true,
      receiverId: true,
    },
  });

  return friendships.map((friendship) =>
    friendship.requesterId === userId ? friendship.receiverId : friendship.requesterId,
  );
}

export async function areFriends(prisma: PrismaClient, firstUserId: string, secondUserId: string) {
  const friendship = await prisma.friendship.findFirst({
    where: {
      status: "ACCEPTED",
      OR: [
        { requesterId: firstUserId, receiverId: secondUserId },
        { requesterId: secondUserId, receiverId: firstUserId },
      ],
    },
    select: { id: true },
  });

  return Boolean(friendship);
}

export async function hasBlockBetween(prisma: PrismaClient, firstUserId: string, secondUserId: string) {
  const block = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: firstUserId, blockedId: secondUserId },
        { blockerId: secondUserId, blockedId: firstUserId },
      ],
    },
    select: { id: true },
  });

  return Boolean(block);
}

export async function assertChatMember(prisma: PrismaClient, chatId: string, userId: string) {
  const member = await prisma.chatMember.findUnique({
    where: {
      chatId_userId: {
        chatId,
        userId,
      },
    },
  });

  if (!member) {
    throw forbidden("You are not a member of this chat.");
  }

  return member;
}
