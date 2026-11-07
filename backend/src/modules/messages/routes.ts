import type { FastifyPluginAsync } from "fastify";
import { MediaPurpose, MessageType, Prisma } from "@prisma/client";
import { z } from "zod";
import { createNotification } from "../../lib/notifications";
import { badRequest, forbidden } from "../../lib/errors";
import { runIdempotentCreate } from "../../lib/idempotency";
import { getChatMessageMediaPolicy } from "../../lib/media-policy";
import { assertOwnedMediaReference } from "../../lib/media-reference";
import { sanitizeUserMessageMetadata } from "../../lib/message-metadata";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { presenceStore } from "../../lib/presence";
import { assertChatMember } from "../../lib/social";
import { getMessagePayload, serializeMessage, touchChatActivity, getMessageSelect } from "../../lib/messages";
import { relativeOrAbsoluteUrlSchema } from "../../lib/url";
import { isNotsipTransferMetadata } from "../../lib/wallet";
import { resolveMessageReactionActive } from "../../lib/message-reactions";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";

const createMessageSchema = z
  .object({
    chatId: z.string().uuid(),
    clientRequestId: z.string().min(1).max(120).optional(),
    type: z.nativeEnum(MessageType).default(MessageType.TEXT),
    content: z.string().max(4000).optional(),
    mediaUrl: relativeOrAbsoluteUrlSchema.optional(),
    replyToId: z.string().uuid().optional(),
    metadata: z.record(z.string(), z.json()).optional(),
    expiresAt: z.coerce.date().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type === MessageType.SYSTEM) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "System messages can only be created by trusted server workflows.",
      });
    }

    if (value.type === MessageType.TEXT && !value.content?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Text messages require content.",
      });
    }

    if (value.type !== MessageType.TEXT && !value.mediaUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Media URL is required for media messages.",
      });
    }
  });

const structuredAttachmentDisplayTypes = new Set(["contact", "location", "poll", "sticker"]);

const reactionSchema = z.object({
  emoji: z.string().min(1).max(10),
  active: z.boolean().optional(),
});

const editMessageSchema = z.object({
  content: z.string().min(1).max(4000),
});

const markReadSchema = z.object({
  chatId: z.string().uuid(),
});

const playMessageSchema = z.object({
  playbackRate: z.number().min(0.5).max(3).optional(),
});

const forwardSchema = z.object({
  chatId: z.string().uuid(),
});

async function resolveOwnedChatMediaUrl(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    ownerId: string;
    type: MessageType;
    mediaUrl?: string;
  },
) {
  if (!input.mediaUrl) {
    return undefined;
  }

  const policy = getChatMessageMediaPolicy(input.type);
  if (!policy) {
    throw badRequest("This message type cannot include media.");
  }

  const media = await assertOwnedMediaReference(fastify.prisma, {
    ownerId: input.ownerId,
    url: input.mediaUrl,
    label: "chat attachment",
    allowedPurposes: [MediaPurpose.CHAT],
    allowedMimePrefixes: policy.allowedMimePrefixes,
    allowedMimeTypes: policy.allowedMimeTypes,
  });

  return input.type === MessageType.VIDEO && media.streamingUrl ? media.streamingUrl : media.publicUrl;
}

function getVisibilityCutoff(member: { clearedAt?: Date | null; deletedAt?: Date | null } | null | undefined) {
  const clearedAt = member?.clearedAt ? new Date(member.clearedAt) : null;
  const deletedAt = member?.deletedAt ? new Date(member.deletedAt) : null;

  if (clearedAt && deletedAt) {
    return clearedAt > deletedAt ? clearedAt : deletedAt;
  }

  return clearedAt ?? deletedAt ?? null;
}

function buildVisibleMessageWhere(chatId: string, viewerId: string, visibilityCutoff?: Date | null): Prisma.MessageWhereInput {
  return {
    chatId,
    ...(visibilityCutoff
      ? {
          createdAt: {
            gt: visibilityCutoff,
          },
        }
      : {}),
    hiddenBy: {
      none: {
        userId: viewerId,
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
  };
}

async function getOtherMembers(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
  currentUserId: string,
) {
  return fastify.prisma.chatMember.findMany({
    where: {
      chatId,
      userId: {
        not: currentUserId,
      },
    },
    select: {
      userId: true,
    },
  });
}

async function getChatMemberIds(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
) {
  return fastify.prisma.chatMember.findMany({
    where: { chatId },
    select: { userId: true },
  });
}

async function emitEventToChatMembers(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
  eventName: string,
  payload: unknown,
) {
  const members = await getChatMemberIds(fastify, chatId);
  members.forEach((member) => {
    fastify.io.to(`user:${member.userId}`).emit(eventName, payload);
  });
}

async function markMessageNotificationsRead(
  fastify: Parameters<FastifyPluginAsync>[0],
  userId: string,
  input: { chatId: string; messageId?: never } | { chatId?: never; messageId: string },
) {
  await fastify.prisma.notification.updateMany({
    where: {
      userId,
      type: "MESSAGE",
      isRead: false,
      data: input.messageId
        ? {
            path: ["messageId"],
            equals: input.messageId,
          }
        : {
            path: ["chatId"],
            equals: input.chatId,
          },
    },
    data: {
      isRead: true,
    },
  });
}

async function emitUpdatedMessageToChat(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
  messageId: string,
  eventName: string,
) {
  const members = await getChatMemberIds(fastify, chatId);
  const payloads = await Promise.all(
    members.map(async (member) => ({
      userId: member.userId,
      payload: serializeMessage(await getMessagePayload(fastify.prisma, messageId, member.userId), member.userId),
    })),
  );

  payloads.forEach((entry) => {
    fastify.io.to(`user:${entry.userId}`).emit(eventName, entry.payload);
  });
}

async function emitMessageToChat(
  fastify: Parameters<FastifyPluginAsync>[0],
  chatId: string,
  actorId: string,
  messageId: string,
) {
  const senderPayload = serializeMessage(await getMessagePayload(fastify.prisma, messageId, actorId), actorId);
  fastify.log.debug({ to: `user:${actorId}`, messageId, chatId }, "emitting message_send to actor");
  fastify.io.to(`user:${actorId}`).emit("message_send", senderPayload);
  const recipients = await getOtherMembers(fastify, chatId, actorId);
  const deliveredToPairs = await Promise.all(
    recipients.map(async (member) => ({
      userId: member.userId,
      online: await presenceStore.isOnline(member.userId),
    })),
  );
  const deliveredToUserIds = deliveredToPairs.filter((member) => member.online).map((member) => member.userId);

  if (deliveredToUserIds.length > 0) {
    const existingMessage = await fastify.prisma.message.findUnique({
      where: { id: messageId },
      select: {
        metadata: true,
      },
    });

    const metadata =
      existingMessage?.metadata && typeof existingMessage.metadata === "object" && !Array.isArray(existingMessage.metadata)
        ? (existingMessage.metadata as Record<string, unknown>)
        : {};
    const existingDeliveredTo = Array.isArray(metadata.deliveredTo)
      ? metadata.deliveredTo.filter((value): value is string => typeof value === "string")
      : [];
    const nextDeliveredTo = Array.from(new Set([...existingDeliveredTo, ...deliveredToUserIds]));

    await fastify.prisma.message.update({
      where: { id: messageId },
      data: {
        metadata: {
          ...metadata,
          deliveredTo: nextDeliveredTo,
        } as Prisma.InputJsonValue,
      },
    });
  }

  const recipientPayloads = await Promise.all(
    recipients.map(async (member) => ({
      userId: member.userId,
      payload: serializeMessage(await getMessagePayload(fastify.prisma, messageId, member.userId), member.userId),
    })),
  );

  recipientPayloads.forEach((entry) => {
    fastify.log.debug({ to: `user:${entry.userId}`, messageId, chatId }, "emitting message_receive to recipient");
    fastify.io.to(`user:${entry.userId}`).emit("message_receive", entry.payload);
  });

  if (deliveredToUserIds.length > 0) {
    fastify.log.debug({ to: `user:${actorId}`, messageId, chatId, deliveredToUserIds }, "emitting message_delivered to actor");
    fastify.io.to(`user:${actorId}`).emit("message_delivered", {
      chatId,
      messageId,
      userIds: deliveredToUserIds,
      deliveredAt: new Date().toISOString(),
    });
  }

  return senderPayload;
}

const messagesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/messages",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z
        .object({
          chatId: z.string().uuid(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const viewerId = request.authUser!.sub;
      const { page, limit, skip } = getPagination(query);

      const member = await assertChatMember(fastify.prisma, query.chatId, viewerId);

      const where = buildVisibleMessageWhere(query.chatId, viewerId, getVisibilityCutoff(member));
      const [items, total] = await Promise.all([
        fastify.prisma.message.findMany({
          where,
          select: getMessageSelect(viewerId),
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.message.count({ where }),
      ]);

      return {
        items: items.reverse().map((message) => serializeMessage(message, viewerId)),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/messages/starred",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z
        .object({
          chatId: z.string().uuid().optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const userId = request.authUser!.sub;
      const { page, limit, skip } = getPagination(query);

      const visibilityMember = query.chatId ? await assertChatMember(fastify.prisma, query.chatId, userId) : null;
      const where: Prisma.MessageStarWhereInput = {
        userId,
        message: query.chatId
          ? buildVisibleMessageWhere(query.chatId, userId, getVisibilityCutoff(visibilityMember))
          : {
              hiddenBy: {
                none: {
                  userId,
                },
              },
              OR: [
                { expiresAt: null },
                {
                  expiresAt: {
                    gt: new Date(),
                  },
                },
              ],
            },
      };

      const [items, total] = await Promise.all([
        fastify.prisma.messageStar.findMany({
          where,
          include: {
            message: {
              select: getMessageSelect(userId),
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.messageStar.count({ where }),
      ]);

      return {
        items: items.map((entry) => serializeMessage(entry.message, userId)),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.post(
    "/messages",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = createMessageSchema.parse(request.body);
      const userId = request.authUser!.sub;
      const isVoiceMessage =
        body.type === MessageType.AUDIO &&
        body.metadata !== null &&
        typeof body.metadata === "object" &&
        body.metadata.voiceMessage === true;
      const isStructuredAttachment =
        body.type === MessageType.TEXT &&
        body.metadata !== null &&
        typeof body.metadata === "object" &&
        typeof body.metadata.displayType === "string" &&
        structuredAttachmentDisplayTypes.has(body.metadata.displayType);
      const featureKey =
        body.type === MessageType.TEXT && !isStructuredAttachment
          ? "messaging.text"
          : isVoiceMessage
            ? "messaging.voice"
            : "messaging.attachments";
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        featureKey,
        body.type === MessageType.TEXT && !isStructuredAttachment
          ? "Chat messaging is temporarily unavailable."
          : isVoiceMessage
            ? "Voice messages are temporarily unavailable."
          : "Chat attachments are temporarily unavailable.",
      );
      const findExistingMessage = () =>
        fastify.prisma.message.findUnique({
          where: {
            senderId_clientRequestId: {
              senderId: userId,
              clientRequestId: body.clientRequestId!,
            },
          },
          select: {
            id: true,
            chatId: true,
            createdAt: true,
          },
        });

      await assertChatMember(fastify.prisma, body.chatId, userId);
      if (body.clientRequestId) {
        const existing = await findExistingMessage();
        if (existing) {
          if (existing.chatId !== body.chatId) {
            throw badRequest("This message retry belongs to a different conversation.");
          }

          return {
            message: serializeMessage(await getMessagePayload(fastify.prisma, existing.id, userId), userId),
          };
        }
      }
      const mediaUrl = await resolveOwnedChatMediaUrl(fastify, {
        ownerId: userId,
        type: body.type,
        mediaUrl: body.mediaUrl,
      });
      const metadata = sanitizeUserMessageMetadata(body.metadata);

      const createMessage = () =>
        fastify.prisma.message.create({
          data: {
            chatId: body.chatId,
            senderId: userId,
            clientRequestId: body.clientRequestId,
            type: body.type,
            content: body.content,
            mediaUrl,
            metadata: metadata as Prisma.InputJsonValue,
            replyToId: body.replyToId,
            expiresAt: body.expiresAt,
            reads: {
              create: {
                userId,
              },
            },
          },
          select: {
            id: true,
            chatId: true,
            createdAt: true,
          },
        });
      const result = body.clientRequestId
        ? await runIdempotentCreate({
            create: createMessage,
            findExisting: findExistingMessage,
          })
        : {
            value: await createMessage(),
            created: true,
          };
      const message = result.value;

      if (!result.created) {
        if (message.chatId !== body.chatId) {
          throw badRequest("This message retry belongs to a different conversation.");
        }

        return {
          message: serializeMessage(await getMessagePayload(fastify.prisma, message.id, userId), userId),
        };
      }

      await touchChatActivity(fastify.prisma, body.chatId, message.createdAt);

      const payload = await emitMessageToChat(fastify, body.chatId, userId, message.id);
      const members = await getOtherMembers(fastify, body.chatId, userId);

      await Promise.all(
        members.map((member) =>
          createNotification(fastify, {
            userId: member.userId,
            actorId: userId,
            type: "MESSAGE",
            data: { chatId: body.chatId, messageId: message.id },
          }),
        ),
      );

      return { message: payload };
    },
  );

  fastify.post(
    "/messages/read-all",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = markReadSchema.parse(request.body);
      const userId = request.authUser!.sub;

      const member = await assertChatMember(fastify.prisma, body.chatId, userId);

      const unreadMessages = await fastify.prisma.message.findMany({
        where: {
          ...buildVisibleMessageWhere(body.chatId, userId, getVisibilityCutoff(member)),
          senderId: {
            not: userId,
          },
          reads: {
            none: {
              userId,
            },
          },
        },
        select: {
          id: true,
        },
      });

      await markMessageNotificationsRead(fastify, userId, { chatId: body.chatId });

      if (unreadMessages.length === 0) {
        return { success: true, count: 0 };
      }

      await fastify.prisma.messageRead.createMany({
        data: unreadMessages.map((message) => ({
          messageId: message.id,
          userId,
        })),
        skipDuplicates: true,
      });

      const readAt = new Date();
      await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: body.chatId,
            userId,
          },
        },
        data: {
          lastReadAt: readAt,
        },
      });

      unreadMessages.forEach((message) => {
        void emitEventToChatMembers(fastify, body.chatId, "message_read", {
          chatId: body.chatId,
          messageId: message.id,
          userId,
          readAt: readAt.toISOString(),
        });
      });

      return { success: true, count: unreadMessages.length };
    },
  );

  fastify.post(
    "/messages/:id/read",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const message = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: { id: true, chatId: true },
      });

      await assertChatMember(fastify.prisma, message.chatId, userId);

      await fastify.prisma.messageRead.upsert({
        where: {
          messageId_userId: {
            messageId: params.id,
            userId,
          },
        },
        update: {
          readAt: new Date(),
        },
        create: {
          messageId: params.id,
          userId,
        },
      });

      await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: message.chatId,
            userId,
          },
        },
        data: {
          lastReadAt: new Date(),
        },
      });
      await markMessageNotificationsRead(fastify, userId, { messageId: params.id });

      await emitEventToChatMembers(fastify, message.chatId, "message_read", {
        chatId: message.chatId,
        messageId: params.id,
        userId,
        readAt: new Date().toISOString(),
      });

      return { success: true };
    },
  );

  fastify.post(
    "/messages/:id/play",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = playMessageSchema.parse(request.body ?? {});
      const userId = request.authUser!.sub;

      const message = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: {
          id: true,
          chatId: true,
          type: true,
          metadata: true,
          senderId: true,
        },
      });

      await assertChatMember(fastify.prisma, message.chatId, userId);

      if (message.type !== MessageType.AUDIO) {
        throw badRequest("Only voice messages can be marked as played.");
      }

      const metadata =
        message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
          ? (message.metadata as Record<string, unknown>)
          : {};
      const currentPlayedBy = Array.isArray(metadata.playedBy)
        ? metadata.playedBy.filter((value): value is string => typeof value === "string")
        : [];

      const nextPlayedBy = currentPlayedBy.includes(userId) ? currentPlayedBy : [...currentPlayedBy, userId];

      await fastify.prisma.message.update({
        where: { id: params.id },
        data: {
          metadata: {
            ...metadata,
            playedBy: nextPlayedBy,
            lastPlaybackRate: body.playbackRate ?? metadata.lastPlaybackRate ?? 1,
            lastPlayedAt: new Date().toISOString(),
          } as Prisma.InputJsonValue,
        },
      });

      await fastify.prisma.messageRead.upsert({
        where: {
          messageId_userId: {
            messageId: params.id,
            userId,
          },
        },
        update: {
          readAt: new Date(),
        },
        create: {
          messageId: params.id,
          userId,
        },
      });

      await fastify.prisma.chatMember.update({
        where: {
          chatId_userId: {
            chatId: message.chatId,
            userId,
          },
        },
        data: {
          lastReadAt: new Date(),
        },
      });
      await markMessageNotificationsRead(fastify, userId, { messageId: params.id });

      await emitUpdatedMessageToChat(fastify, message.chatId, params.id, "message_played");
      await emitEventToChatMembers(fastify, message.chatId, "message_read", {
        chatId: message.chatId,
        messageId: params.id,
        userId,
        readAt: new Date().toISOString(),
      });

      return {
        success: true,
      };
    },
  );

  fastify.post(
    "/messages/:id/react",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = reactionSchema.parse(request.body);
      const userId = request.authUser!.sub;
      const message = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: { chatId: true },
      });

      await assertChatMember(fastify.prisma, message.chatId, userId);

      const existing = await fastify.prisma.messageReaction.findFirst({
        where: {
          messageId: params.id,
          userId,
          emoji: body.emoji,
        },
      });

      const shouldBeActive = resolveMessageReactionActive(Boolean(existing), body.active);
      if (existing && !shouldBeActive) {
        await fastify.prisma.messageReaction.delete({
          where: { id: existing.id },
        });
      } else if (!existing && shouldBeActive) {
        await fastify.prisma.messageReaction.create({
          data: {
            messageId: params.id,
            userId,
            emoji: body.emoji,
          },
        });
      }

      await fastify.prisma.message.update({
        where: { id: params.id },
        data: {
          updatedAt: new Date(),
        },
      });

      const payload = serializeMessage(await getMessagePayload(fastify.prisma, params.id, userId), userId);
      await emitUpdatedMessageToChat(fastify, message.chatId, params.id, "message_reaction");
      return { message: payload };
    },
  );

  fastify.post(
    "/messages/:id/star",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const message = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: { id: true, chatId: true },
      });

      await assertChatMember(fastify.prisma, message.chatId, userId);

      const existing = await fastify.prisma.messageStar.findUnique({
        where: {
          messageId_userId: {
            messageId: params.id,
            userId,
          },
        },
      });

      if (existing) {
        await fastify.prisma.messageStar.delete({
          where: {
            messageId_userId: {
              messageId: params.id,
              userId,
            },
          },
        });
      } else {
        await fastify.prisma.messageStar.create({
          data: {
            messageId: params.id,
            userId,
          },
        });
      }

      return {
        message: serializeMessage(await getMessagePayload(fastify.prisma, params.id, userId), userId),
      };
    },
  );

  fastify.post(
    "/messages/:id/forward",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = forwardSchema.parse(request.body);
      const userId = request.authUser!.sub;

      const source = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: {
          id: true,
          chatId: true,
          type: true,
          content: true,
          mediaUrl: true,
          metadata: true,
          isDeleted: true,
          forwardedCount: true,
        },
      });

      await assertChatMember(fastify.prisma, source.chatId, userId);
      await assertChatMember(fastify.prisma, body.chatId, userId);

      if (source.isDeleted) {
        throw badRequest("Deleted messages cannot be forwarded.");
      }

      if (isNotsipTransferMetadata(source.metadata)) {
        throw badRequest("NotsipBook transfer receipts cannot be forwarded.");
      }

      const forwarded = await fastify.prisma.message.create({
        data: {
          chatId: body.chatId,
          senderId: userId,
          type: source.type,
          content: source.content,
          mediaUrl: source.mediaUrl,
          metadata: ({
            ...(source.metadata as Record<string, unknown>),
            forwarded: true,
            forwardedFromMessageId: source.id,
          }) as Prisma.InputJsonValue,
          forwardedCount: source.forwardedCount + 1,
          reads: {
            create: {
              userId,
            },
          },
        },
      });

      await touchChatActivity(fastify.prisma, body.chatId, forwarded.createdAt);

      const payload = await emitMessageToChat(fastify, body.chatId, userId, forwarded.id);
      const members = await getOtherMembers(fastify, body.chatId, userId);

      await Promise.all(
        members.map((member) =>
          createNotification(fastify, {
            userId: member.userId,
            actorId: userId,
            type: "MESSAGE",
            data: { chatId: body.chatId, messageId: forwarded.id, forwarded: true },
          }),
        ),
      );

      return { message: payload };
    },
  );

  fastify.patch(
    "/messages/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = editMessageSchema.parse(request.body);
      const userId = request.authUser!.sub;
      const existing = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: {
          senderId: true,
          chatId: true,
          metadata: true,
        },
      });

      await assertChatMember(fastify.prisma, existing.chatId, userId);
      if (existing.senderId !== userId) {
        throw forbidden("Only the sender can edit this message.");
      }

      if (isNotsipTransferMetadata(existing.metadata)) {
        throw forbidden("NotsipBook transfer receipts cannot be edited.");
      }

      await fastify.prisma.message.update({
        where: { id: params.id },
        data: {
          content: body.content,
          editedAt: new Date(),
        },
      });

      const payload = serializeMessage(await getMessagePayload(fastify.prisma, params.id, userId), userId);
      await emitUpdatedMessageToChat(fastify, existing.chatId, params.id, "message_update");
      return { message: payload };
    },
  );

  fastify.delete(
    "/messages/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const existing = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: {
          senderId: true,
          chatId: true,
          metadata: true,
        },
      });

      await assertChatMember(fastify.prisma, existing.chatId, userId);
      if (existing.senderId !== userId) {
        throw forbidden("Only the sender can delete this message.");
      }

      if (isNotsipTransferMetadata(existing.metadata)) {
        throw forbidden("NotsipBook transfer receipts cannot be deleted for everyone.");
      }

      await fastify.prisma.message.update({
        where: { id: params.id },
        data: {
          content: null,
          mediaUrl: null,
          isDeleted: true,
          deletedAt: new Date(),
        },
      });

      const payload = serializeMessage(await getMessagePayload(fastify.prisma, params.id, userId), userId);
      await emitUpdatedMessageToChat(fastify, existing.chatId, params.id, "message_update");
      return { message: payload };
    },
  );

  fastify.delete(
    "/messages/:id/for-me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.sub;
      const message = await fastify.prisma.message.findUniqueOrThrow({
        where: { id: params.id },
        select: {
          chatId: true,
          metadata: true,
        },
      });

      await assertChatMember(fastify.prisma, message.chatId, userId);

      if (isNotsipTransferMetadata(message.metadata)) {
        throw forbidden("NotsipBook transfer receipts can only be removed by clearing the full conversation.");
      }

      await fastify.prisma.hiddenMessage.upsert({
        where: {
          messageId_userId: {
            messageId: params.id,
            userId,
          },
        },
        update: {
          hiddenAt: new Date(),
        },
        create: {
          messageId: params.id,
          userId,
        },
      });

      return { success: true };
    },
  );
};

export default messagesRoutes;
