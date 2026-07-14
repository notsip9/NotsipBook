import type { FastifyPluginAsync } from "fastify";
import { ChatType, Prisma } from "@prisma/client";
import { z } from "zod";
import { createNotification } from "../../lib/notifications";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { areFriends, assertChatMember } from "../../lib/social";
import {
  buildMessagePreview,
  createSystemChatMessage,
  getDeliveredUserIds,
  getPlayedUserIds,
  getMessagePayload,
  serializeMessage,
} from "../../lib/messages";
import { getLivePresenceByUserIds } from "../../lib/users";

const createChatSchema = z.object({
  type: z.nativeEnum(ChatType),
  name: z.string().max(120).optional(),
  memberIds: z.array(z.string().uuid()).default([]),
  communityGroupId: z.string().uuid().optional(),
});

const memberMutationSchema = z.object({
  chatId: z.string().uuid(),
  userId: z.string().uuid(),
});

const chatParamsSchema = z.object({
  id: z.string().uuid(),
});

const chatJoinRequestParamsSchema = z.object({
  id: z.string().uuid(),
  requestId: z.string().uuid(),
});

function getVisibilityCutoff(member: { clearedAt?: Date | null; deletedAt?: Date | null } | null | undefined) {
  const clearedAt = member?.clearedAt ? new Date(member.clearedAt) : null;
  const deletedAt = member?.deletedAt ? new Date(member.deletedAt) : null;

  if (clearedAt && deletedAt) {
    return clearedAt > deletedAt ? clearedAt : deletedAt;
  }

  return clearedAt ?? deletedAt ?? null;
}

async function ensureChatAdmin(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
  userId: string,
) {
  const member = await assertChatMember(fastify.prisma, chatId, userId);
  if (member.role !== "ADMIN") {
    throw forbidden("Only chat admins can manage members.");
  }
}

async function ensureJoinRequestChat(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
) {
  const chat = await fastify.prisma.chat.findUnique({
    where: { id: chatId },
    select: {
      id: true,
      type: true,
      name: true,
      communityId: true,
      communityGroupId: true,
      members: {
        select: {
          userId: true,
          role: true,
        },
      },
    },
  });

  if (!chat) {
    throw notFound("Chat not found.");
  }

  if (chat.type !== ChatType.GROUP) {
    throw badRequest("Only group chats support join requests.");
  }

  return chat;
}

async function ensureManageableGroupChat(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
) {
  const chat = await fastify.prisma.chat.findUnique({
    where: { id: chatId },
    select: {
      id: true,
      type: true,
      name: true,
      communityId: true,
      communityGroupId: true,
      createdById: true,
      members: {
        select: {
          userId: true,
          role: true,
        },
      },
    },
  });

  if (!chat) {
    throw notFound("Chat not found.");
  }

  if (chat.type !== ChatType.GROUP) {
    throw badRequest("This action is only available for groups.");
  }

  return chat;
}

function isChatHiddenByLocalDelete(
  chat: Awaited<ReturnType<typeof getChatPayloads>>[number],
  viewerId: string,
) {
  const viewerMembership = chat.members.find((member) => member.userId === viewerId) ?? null;
  if (!viewerMembership?.deletedAt) {
    return false;
  }

  const lastMessage = chat.messages[0];
  if (!lastMessage) {
    return true;
  }

  return new Date(lastMessage.createdAt).getTime() <= new Date(viewerMembership.deletedAt).getTime();
}

function buildChatName(chat: Awaited<ReturnType<typeof getChatPayloads>>[number], viewerId: string) {
  if (chat.name) {
    return chat.name;
  }

  if (chat.type === ChatType.PRIVATE) {
    return chat.members.find((member) => member.userId !== viewerId)?.user.username ?? "Private chat";
  }

  return "Group chat";
}

function getLastMessageDeliveryStatus(
  chat: Awaited<ReturnType<typeof getChatPayloads>>[number],
  viewerId: string,
) {
  const lastMessage = chat.messages[0];
  if (!lastMessage || lastMessage.sender.id !== viewerId) {
    return null;
  }

  const readByOthers = lastMessage.reads.some((read) => read.userId !== viewerId);
  const playedByOthers = getPlayedUserIds(lastMessage.metadata).some((userId) => userId !== viewerId);
  if (lastMessage.type === "AUDIO") {
    if (playedByOthers) {
      return "read" as const;
    }

    const deliveredToUsers = getDeliveredUserIds(lastMessage.metadata);
    return deliveredToUsers.some((userId) => userId !== viewerId) ? ("delivered" as const) : ("sent" as const);
  }

  if (readByOthers) {
    return "read" as const;
  }

  const deliveredToUsers = getDeliveredUserIds(lastMessage.metadata);
  return deliveredToUsers.some((userId) => userId !== viewerId) ? ("delivered" as const) : ("sent" as const);
}

async function serializeChat(
  chat: Awaited<ReturnType<typeof getChatPayloads>>[number],
  viewerId: string,
  unreadCountsByChatId: Map<string, number>,
  livePresenceByUserId: Map<string, boolean> = new Map(),
) {
  const viewerMembership = chat.members.find((member) => member.userId === viewerId) ?? null;
  const visibilityCutoff = getVisibilityCutoff(viewerMembership);
  const unreadCount = unreadCountsByChatId.get(chat.id) ?? 0;

  const latestMessage = chat.messages[0] ?? null;
  const lastMessage =
    latestMessage && (!visibilityCutoff || new Date(latestMessage.createdAt).getTime() > visibilityCutoff.getTime())
      ? latestMessage
      : null;
  const preview = lastMessage ? buildMessagePreview(lastMessage, chat.type) : { text: "No messages yet", senderLabel: null };
  const lastMessageDeliveryStatus = lastMessage ? getLastMessageDeliveryStatus(chat, viewerId) : null;

  return {
    id: chat.id,
    type: chat.type,
    name: buildChatName(chat, viewerId),
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    lastActivityAt: chat.lastMessageAt,
    unreadCount,
    pinned: Boolean(viewerMembership?.pinnedAt),
    pinnedAt: viewerMembership?.pinnedAt ?? null,
    muted: Boolean(viewerMembership?.mutedAt),
    mutedAt: viewerMembership?.mutedAt ?? null,
    preview,
    members: chat.members.map((member) => ({
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
      pinnedAt: member.pinnedAt,
      mutedAt: member.mutedAt,
      user: {
        ...member.user,
        isOnline: livePresenceByUserId.get(member.userId) ?? member.user.isOnline,
      },
    })),
    lastMessage: lastMessage
      ? {
          id: lastMessage.id,
          content: lastMessage.content,
          type: lastMessage.type,
          sender: lastMessage.sender,
          senderId: lastMessage.sender.id,
          createdAt: lastMessage.createdAt,
          isDeleted: lastMessage.isDeleted,
          metadata: lastMessage.metadata,
          readsCount: lastMessage._count.reads,
          deliveryStatus: lastMessageDeliveryStatus,
        }
      : null,
    community: chat.community,
    communityGroup: chat.communityGroup,
  };
}

async function getUnreadCountsForChats(
  fastify: Parameters<FastifyPluginAsync>[0],
  viewerId: string,
  chatIds: string[],
) {
  if (chatIds.length === 0) {
    return new Map<string, number>();
  }

  const rows = await fastify.prisma.$queryRaw<Array<{ chatId: string; unreadCount: number }>>(Prisma.sql`
    SELECT
      m.chat_id AS "chatId",
      COUNT(*)::int AS "unreadCount"
    FROM messages m
    JOIN chat_members viewer_member
      ON viewer_member.chat_id = m.chat_id
     AND viewer_member.user_id = ${viewerId}
    LEFT JOIN hidden_messages hm
      ON hm.message_id = m.id
     AND hm.user_id = ${viewerId}
    LEFT JOIN message_reads mr
      ON mr.message_id = m.id
     AND mr.user_id = ${viewerId}
    WHERE m.chat_id IN (${Prisma.join(chatIds)})
      AND m.sender_id <> ${viewerId}
      AND m.is_deleted = false
      AND m.deleted_at IS NULL
      AND hm.message_id IS NULL
      AND mr.message_id IS NULL
      AND (m.expires_at IS NULL OR m.expires_at > NOW())
      AND (
        (
          viewer_member.cleared_at IS NULL
          AND viewer_member.deleted_at IS NULL
        )
        OR m.created_at > GREATEST(
          COALESCE(viewer_member.cleared_at, to_timestamp(0)),
          COALESCE(viewer_member.deleted_at, to_timestamp(0))
        )
      )
    GROUP BY m.chat_id
  `);

  return new Map(rows.map((row) => [row.chatId, row.unreadCount]));
}

async function getChatPayloads(
  fastify: Parameters<FastifyPluginAsync>[0],
  viewerId: string,
) {
  return fastify.prisma.chat.findMany({
    where: {
      members: {
        some: {
          userId: viewerId,
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
              profilePictureUrl: true,
              isOnline: true,
              lastActive: true,
            },
          },
        },
      },
      messages: {
        where: {
          hiddenBy: {
            none: {
              userId: viewerId,
            },
          },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          content: true,
          type: true,
          metadata: true,
          createdAt: true,
          isDeleted: true,
          reads: {
            select: {
              userId: true,
            },
          },
          _count: {
            select: {
              reads: true,
            },
          },
          sender: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      },
      community: {
        select: {
          id: true,
          name: true,
        },
      },
      communityGroup: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
}

async function getChatPayloadById(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
  viewerId: string,
) {
  return fastify.prisma.chat.findFirst({
    where: {
      id: chatId,
      members: {
        some: {
          userId: viewerId,
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
              profilePictureUrl: true,
              isOnline: true,
              lastActive: true,
            },
          },
        },
      },
      messages: {
        where: {
          hiddenBy: {
            none: {
              userId: viewerId,
            },
          },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          content: true,
          type: true,
          metadata: true,
          createdAt: true,
          isDeleted: true,
          reads: {
            select: {
              userId: true,
            },
          },
          _count: {
            select: {
              reads: true,
            },
          },
          sender: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      },
      community: {
        select: {
          id: true,
          name: true,
        },
      },
      communityGroup: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
}

function sortChats(chats: Awaited<ReturnType<typeof serializeChat>>[]) {
  return chats.sort((left, right) => {
    if (left.pinned !== right.pinned) {
      return left.pinned ? -1 : 1;
    }

    if (left.pinned && right.pinned) {
      return +new Date(right.pinnedAt ?? 0) - +new Date(left.pinnedAt ?? 0);
    }

    return +new Date(right.lastActivityAt ?? right.updatedAt) - +new Date(left.lastActivityAt ?? left.updatedAt);
  });
}

const chatsRoutes: FastifyPluginAsync = async (fastify) => {
  async function emitMessageToUsersWithViewerState(userIds: string[], eventName: string, messageId: string) {
    const uniqueUserIds = Array.from(new Set(userIds));
    const payloads = await Promise.all(
      uniqueUserIds.map(async (userId) => ({
        userId,
        payload: serializeMessage(await getMessagePayload(fastify.prisma, messageId, userId), userId),
      })),
    );

    payloads.forEach((entry) => {
      fastify.io.to(`user:${entry.userId}`).emit(eventName, entry.payload);
    });
  }

  async function emitChatActivity(chatId: string, userIds: string[]) {
    userIds.forEach((userId) => {
      fastify.io.to(`user:${userId}`).emit("chat_activity", {
        chatId,
        at: new Date().toISOString(),
      });
    });
  }

  fastify.get(
    "/chats",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const viewerId = request.authUser!.sub;
      const items = await getChatPayloads(fastify, viewerId);
      const visibleItems = items.filter((chat) => !isChatHiddenByLocalDelete(chat, viewerId));
      const unreadCountsByChatId = await getUnreadCountsForChats(
        fastify,
        viewerId,
        visibleItems.map((chat) => chat.id),
      );
      const livePresenceByUserId = await getLivePresenceByUserIds(
        visibleItems.flatMap((chat) => chat.members.map((member) => member.userId)),
      );
      const result = sortChats(
        await Promise.all(
          visibleItems.map((chat) => serializeChat(chat, viewerId, unreadCountsByChatId, livePresenceByUserId)),
        ),
      );

      return {
        items: result.slice(skip, skip + limit),
        meta: buildPaginationMeta(result.length, page, limit),
      };
    },
  );

  fastify.get(
    "/chats/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const viewerId = request.authUser!.sub;
      const chat = await fastify.prisma.chat.findFirst({
        where: {
          id: params.id,
          members: {
            some: {
              userId: viewerId,
            },
          },
        },
        include: {
          members: {
            include: {
              user: {
                select: {
                  id: true,
                  username: true,
                  profilePictureUrl: true,
                  isOnline: true,
                  lastActive: true,
                },
              },
            },
          },
          messages: {
            where: {
              hiddenBy: {
                none: {
                  userId: viewerId,
                },
              },
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            take: 1,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              content: true,
              type: true,
              metadata: true,
              createdAt: true,
              isDeleted: true,
              reads: {
                select: {
                  userId: true,
                },
              },
              _count: {
                select: {
                  reads: true,
                },
              },
              sender: {
                select: {
                  id: true,
                  username: true,
                },
              },
            },
          },
          community: {
            select: {
              id: true,
              name: true,
            },
          },
          communityGroup: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      if (!chat) {
        throw notFound("Chat not found.");
      }

      const unreadCountsByChatId = await getUnreadCountsForChats(fastify, viewerId, [chat.id]);
      const livePresenceByUserId = await getLivePresenceByUserIds(chat.members.map((member) => member.userId));

      return {
        chat: await serializeChat(chat, viewerId, unreadCountsByChatId, livePresenceByUserId),
      };
    },
  );

  fastify.post(
    "/chats/create",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = createChatSchema.parse(request.body);
      const creatorId = request.authUser!.sub;
      const uniqueMembers = Array.from(new Set(body.memberIds.filter((id) => id !== creatorId)));

      if (body.type === ChatType.COMMUNITY) {
        throw badRequest("Use the communities flow to organize groups. Direct community chats are no longer created.");
      }

      if (body.type === ChatType.PRIVATE) {
        if (uniqueMembers.length !== 1) {
          throw badRequest("Private chats require exactly one other user.");
        }

        if (!(await areFriends(fastify.prisma, creatorId, uniqueMembers[0]!))) {
          throw forbidden("You can only start private chats with friends.");
        }

        const existingPrivateChats = await fastify.prisma.chat.findMany({
          where: {
            type: ChatType.PRIVATE,
            members: {
              some: {
                userId: creatorId,
              },
            },
            AND: {
              members: {
                some: {
                  userId: uniqueMembers[0],
                },
              },
            },
          },
          include: {
            _count: {
              select: {
                members: true,
              },
            },
          },
        });

        const existing = existingPrivateChats.find((chat) => chat._count.members === 2);
        if (existing) {
          const existingChat = await getChatPayloadById(fastify, existing.id, creatorId);
          if (!existingChat) {
            throw notFound("Chat not found.");
          }
          return {
            chat: await serializeChat(
              existingChat,
              creatorId,
              await getUnreadCountsForChats(fastify, creatorId, [existingChat.id]),
              await getLivePresenceByUserIds(existingChat.members.map((member) => member.userId)),
            ),
          };
        }
      }

      const chat = await fastify.prisma.chat.create({
        data: {
          type: body.type,
          name: body.name,
          createdById: creatorId,
          communityGroupId: body.communityGroupId,
          members: {
            create: [creatorId, ...uniqueMembers].map((userId) => ({
              userId,
              role: userId === creatorId ? "ADMIN" : "MEMBER",
            })),
          },
        },
      });

      if (body.type !== ChatType.PRIVATE) {
        const systemMessage = await createSystemChatMessage(fastify.prisma, {
          chatId: chat.id,
          senderId: creatorId,
          content: "You created the group",
          metadata: {
            eventType: "group_created",
          },
        });
        await emitMessageToUsersWithViewerState([creatorId, ...uniqueMembers], "message_receive", systemMessage.id);
      }

      await emitChatActivity(chat.id, [creatorId, ...uniqueMembers]);

      const createdChat = await getChatPayloadById(fastify, chat.id, creatorId);
      if (!createdChat) {
        throw notFound("Chat not found.");
      }

      return {
        chat: await serializeChat(
          createdChat,
          creatorId,
          await getUnreadCountsForChats(fastify, creatorId, [createdChat.id]),
          await getLivePresenceByUserIds(createdChat.members.map((member) => member.userId)),
        ),
      };
    },
  );

  fastify.post(
    "/chats/:id/join-requests",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatParamsSchema.parse(request.params);
      const requesterId = request.authUser!.sub;
      const chat = await ensureJoinRequestChat(fastify, params.id);

      const existingMember = chat.members.find((member) => member.userId === requesterId);
      if (existingMember) {
        return {
          request: null,
          alreadyMember: true,
        };
      }

      const joinRequest = await fastify.prisma.chatJoinRequest.upsert({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId: requesterId,
          },
        },
        update: {
          status: "PENDING",
          reviewedAt: null,
          reviewedById: null,
        },
        create: {
          chatId: params.id,
          userId: requesterId,
        },
      });

      const admins = chat.members.filter((member) => member.role === "ADMIN" && member.userId !== requesterId);
      await Promise.all(
        admins.map((admin) =>
          createNotification(fastify, {
            userId: admin.userId,
            actorId: requesterId,
            type: "SYSTEM",
            data: {
              kind: "chat_join_request",
              chatId: chat.id,
              requestId: joinRequest.id,
            },
          }),
        ),
      );

      return {
        request: joinRequest,
        alreadyMember: false,
      };
    },
  );

  fastify.get(
    "/chats/:id/join-requests",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatParamsSchema.parse(request.params);
      await ensureChatAdmin(fastify, params.id, request.authUser!.sub);

      const requests = await fastify.prisma.chatJoinRequest.findMany({
        where: {
          chatId: params.id,
          status: "PENDING",
        },
        orderBy: {
          createdAt: "asc",
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              profilePictureUrl: true,
            },
          },
        },
      });

      return {
        items: requests.map((entry) => ({
          id: entry.id,
          userId: entry.userId,
          status: entry.status,
          createdAt: entry.createdAt,
          user: entry.user,
        })),
      };
    },
  );

  fastify.post(
    "/chats/:id/join-requests/:requestId/approve",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatJoinRequestParamsSchema.parse(request.params);
      const adminId = request.authUser!.sub;
      await ensureChatAdmin(fastify, params.id, adminId);

      const joinRequest = await fastify.prisma.chatJoinRequest.findFirst({
        where: {
          id: params.requestId,
          chatId: params.id,
        },
        include: {
          chat: {
            select: {
              communityId: true,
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

      if (!joinRequest) {
        throw notFound("Join request not found.");
      }

      if (joinRequest.status !== "PENDING") {
        throw badRequest("That request has already been handled.");
      }

      await fastify.prisma.$transaction(async (tx) => {
        await tx.chatJoinRequest.update({
          where: { id: joinRequest.id },
          data: {
            status: "APPROVED",
            reviewedAt: new Date(),
            reviewedById: adminId,
          },
        });

        await tx.chatMember.upsert({
          where: {
            chatId_userId: {
              chatId: params.id,
              userId: joinRequest.userId,
            },
          },
          update: {},
          create: {
            chatId: params.id,
            userId: joinRequest.userId,
            role: "MEMBER",
          },
        });

        if (joinRequest.chat.communityId) {
          await tx.communityMember.upsert({
            where: {
              communityId_userId: {
                communityId: joinRequest.chat.communityId,
                userId: joinRequest.userId,
              },
            },
            update: {},
            create: {
              communityId: joinRequest.chat.communityId,
              userId: joinRequest.userId,
              role: "MEMBER",
            },
          });
        }
      });

      const systemMessage = await createSystemChatMessage(fastify.prisma, {
        chatId: params.id,
        senderId: adminId,
        content: `${joinRequest.user.username} has been approved to join by the admin`,
        metadata: {
          eventType: "member_approved",
          approvedUserId: joinRequest.userId,
          approvedById: adminId,
        },
      });
      const memberIds = (
        await fastify.prisma.chatMember.findMany({
          where: {
            chatId: params.id,
          },
          select: {
            userId: true,
          },
        })
      ).map((member) => member.userId);
      await emitMessageToUsersWithViewerState(memberIds, "message_receive", systemMessage.id);
      await emitChatActivity(params.id, memberIds);

      return {
        success: true,
      };
    },
  );

  fastify.post(
    "/chats/:id/join-requests/:requestId/reject",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatJoinRequestParamsSchema.parse(request.params);
      const adminId = request.authUser!.sub;
      await ensureChatAdmin(fastify, params.id, adminId);

      const joinRequest = await fastify.prisma.chatJoinRequest.findFirst({
        where: {
          id: params.requestId,
          chatId: params.id,
        },
      });

      if (!joinRequest) {
        throw notFound("Join request not found.");
      }

      if (joinRequest.status !== "PENDING") {
        throw badRequest("That request has already been handled.");
      }

      await fastify.prisma.chatJoinRequest.update({
        where: { id: joinRequest.id },
        data: {
          status: "REJECTED",
          reviewedAt: new Date(),
          reviewedById: adminId,
        },
      });

      return {
        success: true,
      };
    },
  );

  fastify.post(
    "/chats/:id/clear",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatParamsSchema.parse(request.params);
      const userId = request.authUser!.sub;

      const member = await assertChatMember(fastify.prisma, params.id, userId);
      const now = new Date();

      await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId,
          },
        },
        data: {
          clearedAt: now,
          deletedAt: null,
        },
      });

      return {
        success: true,
        clearedAt: now.toISOString(),
      };
    },
  );

  fastify.post(
    "/chats/:id/delete-local",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatParamsSchema.parse(request.params);
      const userId = request.authUser!.sub;
      const now = new Date();

      await assertChatMember(fastify.prisma, params.id, userId);

      await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId,
          },
        },
        data: {
          clearedAt: now,
          deletedAt: now,
        },
      });

      return {
        success: true,
        deletedAt: now.toISOString(),
      };
    },
  );

  fastify.post(
    "/chats/:id/leave",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatParamsSchema.parse(request.params);
      const userId = request.authUser!.sub;
      const chat = await ensureManageableGroupChat(fastify, params.id);
      const currentMember = chat.members.find((member) => member.userId === userId);

      if (!currentMember) {
        throw forbidden("You are not a member of this chat.");
      }

      const otherAdmins = chat.members.filter((member) => member.role === "ADMIN" && member.userId !== userId);
      if (currentMember.role === "ADMIN" && otherAdmins.length === 0) {
        throw badRequest("Promote another admin before leaving this group.");
      }

      await fastify.prisma.chatMember.delete({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId,
          },
        },
      });

      const currentUser = await fastify.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { username: true },
      });
      const systemMessage = await createSystemChatMessage(fastify.prisma, {
        chatId: params.id,
        senderId: userId,
        content: `${currentUser.username} left`,
        metadata: {
          eventType: "member_left",
          removedUserId: userId,
        },
      });
      const remainingMemberIds = (
        await fastify.prisma.chatMember.findMany({
          where: {
            chatId: params.id,
          },
          select: {
            userId: true,
          },
        })
      ).map((member) => member.userId);
      await emitMessageToUsersWithViewerState([...remainingMemberIds, userId], "message_receive", systemMessage.id);
      await emitChatActivity(params.id, [...remainingMemberIds, userId]);

      return {
        success: true,
      };
    },
  );

  fastify.post(
    "/chats/:id/pin",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const member = await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId: request.authUser!.sub,
          },
        },
        data: {
          pinnedAt: new Date(),
        },
      });

      return { member };
    },
  );

  fastify.post(
    "/chats/:id/unpin",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const member = await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId: request.authUser!.sub,
          },
        },
        data: {
          pinnedAt: null,
        },
      });

      return { member };
    },
  );

  fastify.post(
    "/chats/:id/mute",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const member = await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId: request.authUser!.sub,
          },
        },
        data: {
          mutedAt: new Date(),
        },
      });

      return { member };
    },
  );

  fastify.post(
    "/chats/:id/unmute",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const member = await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: params.id,
            userId: request.authUser!.sub,
          },
        },
        data: {
          mutedAt: null,
        },
      });

      return { member };
    },
  );

  fastify.post(
    "/chats/make-admin",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = memberMutationSchema.parse(request.body);
      await ensureChatAdmin(fastify, body.chatId, request.authUser!.sub);
      const chat = await ensureManageableGroupChat(fastify, body.chatId);

      if (!chat.members.some((member) => member.userId === body.userId)) {
        throw notFound("Member not found.");
      }

      const member = await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: body.chatId,
            userId: body.userId,
          },
        },
        data: {
          role: "ADMIN",
        },
      });

      const promotedUser = await fastify.prisma.user.findUniqueOrThrow({
        where: { id: body.userId },
        select: { username: true },
      });
      const systemMessage = await createSystemChatMessage(fastify.prisma, {
        chatId: body.chatId,
        senderId: request.authUser!.sub,
        content: `${promotedUser.username} is now an admin`,
        metadata: {
          eventType: "member_promoted",
          promotedUserId: body.userId,
        },
      });
      const memberIds = chat.members.map((entry) => entry.userId);
      await emitMessageToUsersWithViewerState(memberIds, "message_receive", systemMessage.id);
      await emitChatActivity(body.chatId, memberIds);

      return { member };
    },
  );

  fastify.post(
    "/chats/add-member",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = memberMutationSchema.parse(request.body);
      await ensureChatAdmin(fastify, body.chatId, request.authUser!.sub);
      const chat = await ensureManageableGroupChat(fastify, body.chatId);

      const member = await fastify.prisma.chatMember.upsert({
        where: {
          chatId_userId: {
            chatId: body.chatId,
            userId: body.userId,
          },
        },
        update: {},
        create: {
          chatId: body.chatId,
          userId: body.userId,
          role: "MEMBER",
        },
      });

      if (chat.communityId) {
        await fastify.prisma.communityMember.upsert({
          where: {
            communityId_userId: {
              communityId: chat.communityId,
              userId: body.userId,
            },
          },
          update: {},
          create: {
            communityId: chat.communityId,
            userId: body.userId,
            role: "MEMBER",
          },
        });
      }

      const addedUser = await fastify.prisma.user.findUniqueOrThrow({
        where: { id: body.userId },
        select: { username: true },
      });
      const systemMessage = await createSystemChatMessage(fastify.prisma, {
        chatId: body.chatId,
        senderId: request.authUser!.sub,
        content: `You added ${addedUser.username}`,
        metadata: {
          eventType: "member_added",
          addedUserId: body.userId,
        },
      });
      const memberIds = (
        await fastify.prisma.chatMember.findMany({
          where: {
            chatId: body.chatId,
          },
          select: {
            userId: true,
          },
        })
      ).map((entry) => entry.userId);
      await emitMessageToUsersWithViewerState(memberIds, "message_receive", systemMessage.id);
      await emitChatActivity(body.chatId, memberIds);

      return { member };
    },
  );

  fastify.post(
    "/chats/remove-member",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = memberMutationSchema.parse(request.body);
      const chat = await ensureManageableGroupChat(fastify, body.chatId);
      if (body.userId !== request.authUser!.sub) {
        await ensureChatAdmin(fastify, body.chatId, request.authUser!.sub);
      } else {
        await assertChatMember(fastify.prisma, body.chatId, request.authUser!.sub);
      }

      const targetMember = chat.members.find((member) => member.userId === body.userId);
      if (!targetMember) {
        throw notFound("Member not found.");
      }

      const otherAdmins = chat.members.filter((member) => member.role === "ADMIN" && member.userId !== body.userId);
      if (targetMember.role === "ADMIN" && otherAdmins.length === 0) {
        throw badRequest("Promote another admin before removing the last admin.");
      }

      await fastify.prisma.chatMember.delete({
        where: {
          chatId_userId: {
            chatId: body.chatId,
            userId: body.userId,
          },
        },
      });

      const removedUser = await fastify.prisma.user.findUniqueOrThrow({
        where: { id: body.userId },
        select: { username: true },
      });
      const systemMessage = await createSystemChatMessage(fastify.prisma, {
        chatId: body.chatId,
        senderId: request.authUser!.sub,
        content: `${removedUser.username} left`,
        metadata: {
          eventType: "member_left",
          removedUserId: body.userId,
        },
      });
      const remainingMemberIds = (
        await fastify.prisma.chatMember.findMany({
          where: {
            chatId: body.chatId,
          },
          select: {
            userId: true,
          },
        })
      ).map((entry) => entry.userId);
      await emitMessageToUsersWithViewerState([...remainingMemberIds, body.userId], "message_receive", systemMessage.id);
      await emitChatActivity(body.chatId, [...remainingMemberIds, body.userId]);

      return { success: true };
    },
  );

  fastify.delete(
    "/chats/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chatParamsSchema.parse(request.params);
      const userId = request.authUser!.sub;
      await ensureChatAdmin(fastify, params.id, userId);
      const chat = await ensureManageableGroupChat(fastify, params.id);
      const memberIds = chat.members.map((member) => member.userId);

      await fastify.prisma.$transaction(async (tx) => {
        await tx.chat.delete({
          where: {
            id: params.id,
          },
        });

        if (chat.communityGroupId) {
          await tx.communityGroup.delete({
            where: {
              id: chat.communityGroupId,
            },
          });
        }
      });

      memberIds.forEach((memberId) => {
        fastify.io.to(`user:${memberId}`).emit("chat_deleted", {
          chatId: params.id,
          deletedById: userId,
        });
      });
      await emitChatActivity(params.id, memberIds);

      return {
        success: true,
      };
    },
  );
};

export default chatsRoutes;
