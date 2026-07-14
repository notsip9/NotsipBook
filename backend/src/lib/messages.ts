import { MessageType, Prisma, type ChatType, type PrismaClient } from "@prisma/client";
import { isNotsipTransferMetadata } from "./wallet";

function truncate(value: string, max = 32) {
  return value.length > max ? `${value.slice(0, max - 3).trimEnd()}...` : value;
}

function stripFormatting(value: string) {
  return value.replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
}

export function getDeliveredUserIds(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return [] as string[];
  }

  const deliveredTo = (metadata as Record<string, unknown>).deliveredTo;
  if (!Array.isArray(deliveredTo)) {
    return [] as string[];
  }

  return deliveredTo.filter((value): value is string => typeof value === "string");
}

export function getPlayedUserIds(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return [] as string[];
  }

  const playedBy = (metadata as Record<string, unknown>).playedBy;
  if (!Array.isArray(playedBy)) {
    return [] as string[];
  }

  return playedBy.filter((value): value is string => typeof value === "string");
}

export function getMessageSelect(viewerId: string) {
  return {
    id: true,
    chatId: true,
    senderId: true,
    type: true,
    content: true,
    mediaUrl: true,
    metadata: true,
    replyToId: true,
    createdAt: true,
    updatedAt: true,
    editedAt: true,
    deletedAt: true,
    isDeleted: true,
    expiresAt: true,
    forwardedCount: true,
    sender: {
      select: {
        id: true,
        username: true,
        profilePictureUrl: true,
      },
    },
    reads: {
      select: {
        userId: true,
        readAt: true,
        user: {
          select: {
            id: true,
            username: true,
            profilePictureUrl: true,
          },
        },
      },
    },
    reactions: {
      include: {
        user: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    },
    stars: {
      where: {
        userId: viewerId,
      },
      select: {
        userId: true,
      },
    },
    replyTo: {
      select: {
        id: true,
        content: true,
        sender: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    },
    chat: {
      select: {
        members: {
          select: {
            userId: true,
            user: {
              select: {
                isOnline: true,
              },
            },
          },
        },
      },
    },
    _count: {
      select: {
        reads: true,
        reactions: true,
        stars: true,
      },
    },
  };
}

export function serializeMessage(message: any, viewerId: string) {
  const deliveredTo = getDeliveredUserIds(message.metadata);
  const playedBy = getPlayedUserIds(message.metadata);
  const otherParticipantIds = Array.isArray(message.chat?.members)
    ? message.chat.members
        .map((member: { userId?: string }) => member.userId)
        .filter((userId: unknown): userId is string => typeof userId === "string" && userId !== viewerId)
    : [];
  const requiresAllRecipients = otherParticipantIds.length > 1;
  const readByOthers = message.reads
    .map((read: { userId: string }) => read.userId)
    .filter((userId: string) => userId !== viewerId);
  const deliveryBasis = deliveredTo.length > 0 ? deliveredTo : readByOthers;
  const readBasis = message.type === MessageType.AUDIO ? playedBy.filter((userId) => userId !== viewerId) : readByOthers;
  const hasDelivered = otherParticipantIds.length === 0
    ? false
    : requiresAllRecipients
      ? otherParticipantIds.every((userId: string) => deliveryBasis.includes(userId) || readBasis.includes(userId))
      : otherParticipantIds.some((userId: string) => deliveryBasis.includes(userId) || readBasis.includes(userId));
  const hasRead = otherParticipantIds.length === 0
    ? false
    : requiresAllRecipients
      ? otherParticipantIds.every((userId: string) => readBasis.includes(userId))
      : otherParticipantIds.some((userId: string) => readBasis.includes(userId));
  const deliveryStatus =
    message.senderId !== viewerId
      ? null
      : hasRead
        ? "read"
        : hasDelivered
          ? "delivered"
          : "sent";

  const { chat, ...rest } = message;

  return {
    ...rest,
    isReadByViewer: message.reads.some((read: { userId: string }) => read.userId === viewerId),
    reactionsCount: message._count.reactions,
    readsCount: message._count.reads,
    starsCount: message._count.stars,
    starredByViewer: message.stars.length > 0,
    playedByViewer: playedBy.includes(viewerId),
    deliveryStatus,
  };
}

export async function getMessagePayload(prisma: PrismaClient, messageId: string, viewerId: string) {
  return prisma.message.findUniqueOrThrow({
    where: { id: messageId },
    select: getMessageSelect(viewerId),
  });
}

export async function touchChatActivity(prisma: PrismaClient, chatId: string, at = new Date()) {
  await prisma.chat.update({
    where: { id: chatId },
    data: {
      lastMessageAt: at,
    },
  });
}

export async function createSystemChatMessage(
  prisma: PrismaClient,
  input: {
    chatId: string;
    senderId: string;
    content: string;
    metadata?: Record<string, unknown>;
    createdAt?: Date;
  },
) {
  const createdAt = input.createdAt ?? new Date();
  const message = await prisma.message.create({
    data: {
      chatId: input.chatId,
      senderId: input.senderId,
      type: MessageType.SYSTEM,
      content: input.content,
      metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      createdAt,
      reads: {
        create: {
          userId: input.senderId,
        },
      },
    },
  });

  await touchChatActivity(prisma, input.chatId, createdAt);
  return message;
}

export function buildMessagePreview(
  message: {
    content: string | null;
    type: MessageType;
    isDeleted: boolean;
    metadata: unknown;
    sender?: { username: string } | null;
  },
  chatType: ChatType,
) {
  if (message.isDeleted) {
    return {
      text: "This message was deleted",
      senderLabel: null,
    };
  }

  const metadata = (message.metadata ?? {}) as Record<string, unknown>;
  const displayType = typeof metadata.displayType === "string" ? metadata.displayType : null;
  const eventType = typeof metadata.eventType === "string" ? metadata.eventType : null;

  let text = "Message";

  if (message.type === MessageType.SYSTEM) {
    if (eventType === "call") {
      const status = String(metadata.callStatus ?? "").toLowerCase();
      const callType = String(metadata.callType ?? "").toLowerCase();

      if (status === "missed") {
        text = `Missed ${callType || "voice"} call`;
      } else if (status === "rejected") {
        text = `${callType || "voice"} call declined`;
      } else if (status === "cancelled") {
        text = `${callType || "voice"} call cancelled`;
      } else {
        text = `${callType || "voice"} call`;
      }
    } else {
      text = message.content ?? "System message";
    }
  } else if (displayType === "gif") {
    text = "GIF";
  } else if (displayType === "sticker") {
    text = "Sticker";
  } else if (displayType === "status_reply") {
    text = "Replied to your status";
  } else if (displayType === "contact") {
    text = "Contact card";
  } else if (displayType === "location") {
    text = "Location";
  } else if (displayType === "notsip_transfer" || isNotsipTransferMetadata(message.metadata)) {
    const amount = typeof metadata.amountNotsip === "string" ? metadata.amountNotsip : null;
    text = amount ? `NotsipBooks transfer · ${amount} NB` : "NotsipBooks transfer";
  } else if (message.type === MessageType.IMAGE) {
    text = "Photo";
  } else if (message.type === MessageType.VIDEO) {
    text = "Video";
  } else if (message.type === MessageType.AUDIO) {
    text = "Voice message";
  } else if (message.type === MessageType.DOCUMENT) {
    text = String(metadata.filename ?? "Document");
  } else {
    text = truncate(stripFormatting(message.content ?? "") || "Message");
  }

  const senderLabel = chatType !== "PRIVATE" && message.sender?.username ? message.sender.username : null;
  return { text, senderLabel };
}
