"use client";

import {
  differenceInMinutes,
  format,
  formatDistanceToNowStrict,
  isThisWeek,
  isToday,
  isYesterday,
} from "date-fns";

export type ChatDetail = {
  id: string;
  type: "PRIVATE" | "GROUP" | "COMMUNITY";
  name: string;
  unreadCount: number;
  lastActivityAt: string | null;
  pinned: boolean;
  pinnedAt: string | null;
  muted: boolean;
  mutedAt: string | null;
  preview: {
    text: string;
    senderLabel: string | null;
  };
  members: Array<{
    userId: string;
    role: "ADMIN" | "MEMBER";
    joinedAt: string;
    pinnedAt: string | null;
    mutedAt: string | null;
    user: {
      id: string;
      username: string;
      profilePictureUrl: string | null;
      isOnline: boolean;
      lastActive: string | null;
    };
  }>;
  community: { id: string; name: string } | null;
  communityGroup: { id: string; name: string } | null;
};

export type ChatMessage = {
  id: string;
  chatId: string;
  senderId: string;
  type: "TEXT" | "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT" | "SYSTEM";
  content: string | null;
  mediaUrl: string | null;
  metadata: Record<string, unknown>;
  replyToId: string | null;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  isDeleted: boolean;
  expiresAt: string | null;
  forwardedCount: number;
  sender: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
  reads: Array<{
    userId: string;
    readAt: string;
    user: {
      id: string;
      username: string;
      profilePictureUrl: string | null;
    };
  }>;
  reactions: Array<{
    id: string;
    userId: string;
    emoji: string;
    createdAt: string;
    user: {
      id: string;
      username: string;
    };
  }>;
  replyTo: {
    id: string;
    content: string | null;
    sender: {
      id: string;
      username: string;
    };
  } | null;
  isReadByViewer: boolean;
  reactionsCount: number;
  readsCount: number;
  starsCount: number;
  starredByViewer: boolean;
  playedByViewer: boolean;
  deliveryStatus: "sent" | "delivered" | "read" | null;
  clientStatus?: "sending" | "queued" | "failed";
};

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

const DELIVERY_STATUS_RANK: Record<NonNullable<ChatMessage["deliveryStatus"]>, number> = {
  sent: 0,
  delivered: 1,
  read: 2,
};

function isLaterDate(left: string | null | undefined, right: string | null | undefined) {
  if (!left) {
    return false;
  }

  if (!right) {
    return true;
  }

  return +new Date(left) >= +new Date(right);
}

function pickLaterDate(left: string | null, right: string | null) {
  if (!left) {
    return right;
  }

  if (!right) {
    return left;
  }

  return +new Date(left) >= +new Date(right) ? left : right;
}

function mergeStringArray(left: unknown, right: unknown) {
  return Array.from(
    new Set([
      ...(Array.isArray(left) ? left.filter((value): value is string => typeof value === "string") : []),
      ...(Array.isArray(right) ? right.filter((value): value is string => typeof value === "string") : []),
    ]),
  );
}

function mergeMessageMetadata(current: Record<string, unknown>, incoming: Record<string, unknown>) {
  return {
    ...current,
    ...incoming,
    deliveredTo: mergeStringArray(current.deliveredTo, incoming.deliveredTo),
    playedBy: mergeStringArray(current.playedBy, incoming.playedBy),
  };
}

function mergeMessageReads(current: ChatMessage["reads"], incoming: ChatMessage["reads"]) {
  const readsByUser = new Map<string, ChatMessage["reads"][number]>();
  [...current, ...incoming].forEach((read) => {
    const existing = readsByUser.get(read.userId);
    if (!existing || isLaterDate(read.readAt, existing.readAt)) {
      readsByUser.set(read.userId, read);
    }
  });

  return Array.from(readsByUser.values()).sort((left, right) => +new Date(left.readAt) - +new Date(right.readAt));
}

export function maxDeliveryStatus(
  current: ChatMessage["deliveryStatus"],
  incoming: ChatMessage["deliveryStatus"],
) {
  if (!current) {
    return incoming;
  }

  if (!incoming) {
    return current;
  }

  return DELIVERY_STATUS_RANK[incoming] > DELIVERY_STATUS_RANK[current] ? incoming : current;
}

function getParticipantDeliverySets(message: Pick<ChatMessage, "metadata" | "reads" | "type">, viewerId: string) {
  const deliveredTo = Array.isArray(message.metadata.deliveredTo)
    ? message.metadata.deliveredTo.filter((value): value is string => typeof value === "string")
    : [];
  const playedBy = Array.isArray(message.metadata.playedBy)
    ? message.metadata.playedBy.filter((value): value is string => typeof value === "string")
    : [];
  const readBy = message.reads
    .map((entry) => entry.userId)
    .filter((userId) => userId !== viewerId);

  return {
    deliveredTo,
    playedBy,
    readBy,
  };
}

export function computeOutgoingDeliveryStatus(
  message: Pick<ChatMessage, "senderId" | "type" | "reads" | "metadata" | "deliveryStatus">,
  viewerId: string,
  participantIds: string[],
): ChatMessage["deliveryStatus"] {
  if (message.senderId !== viewerId) {
    return null;
  }

  const otherParticipantIds = Array.from(new Set(participantIds.filter((userId) => userId !== viewerId)));
  if (otherParticipantIds.length === 0) {
    return message.deliveryStatus ?? "sent";
  }

  const requiresAllRecipients = otherParticipantIds.length > 1;
  const { deliveredTo, playedBy, readBy } = getParticipantDeliverySets(message, viewerId);
  const deliveryBasis = deliveredTo.length > 0 ? deliveredTo : readBy;
  const readBasis = message.type === "AUDIO" ? playedBy : readBy;

  const hasDelivered = requiresAllRecipients
    ? otherParticipantIds.every((userId) => deliveryBasis.includes(userId) || readBasis.includes(userId))
    : otherParticipantIds.some((userId) => deliveryBasis.includes(userId) || readBasis.includes(userId));
  const hasRead = requiresAllRecipients
    ? otherParticipantIds.every((userId) => readBasis.includes(userId))
    : otherParticipantIds.some((userId) => readBasis.includes(userId));

  if (hasRead) {
    return "read";
  }

  if (hasDelivered) {
    return "delivered";
  }

  return "sent";
}

export function applyMessageReadReceipt(
  message: ChatMessage,
  payload: { userId: string; readAt: string },
  viewerId: string,
  participantIds: string[],
  getUserSnapshot: (userId: string) => {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  },
) {
  const reads = mergeMessageReads(message.reads, [
    {
      userId: payload.userId,
      readAt: payload.readAt,
      user: getUserSnapshot(payload.userId),
    },
  ]);
  const nextMessage: ChatMessage = {
    ...message,
    reads,
    readsCount: Math.max(message.readsCount, reads.length),
    isReadByViewer: message.isReadByViewer || payload.userId === viewerId,
  };

  return {
    ...nextMessage,
    deliveryStatus: maxDeliveryStatus(
      message.deliveryStatus,
      computeOutgoingDeliveryStatus(nextMessage, viewerId, participantIds),
    ),
  };
}

export function applyMessageDeliveredReceipt(
  message: ChatMessage,
  payload: { userIds?: string[] },
  viewerId: string,
  participantIds: string[],
) {
  if (message.senderId !== viewerId) {
    return message;
  }

  const metadata = {
    ...message.metadata,
    deliveredTo: mergeStringArray(message.metadata.deliveredTo, payload.userIds ?? []),
  };
  const nextMessage: ChatMessage = {
    ...message,
    metadata,
  };

  return {
    ...nextMessage,
    deliveryStatus: maxDeliveryStatus(
      message.deliveryStatus,
      computeOutgoingDeliveryStatus(nextMessage, viewerId, participantIds),
    ),
  };
}

export function formatDayLabel(value: string) {
  const date = new Date(value);
  if (isToday(date)) {
    return "Today";
  }

  if (isYesterday(date)) {
    return "Yesterday";
  }

  return format(date, "d MMMM yyyy");
}

export function formatMessageTime(value: string) {
  return format(new Date(value), "HH:mm");
}

export function formatChatTimestamp(value: string | null) {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (isToday(date)) {
    return format(date, "h:mm a");
  }

  if (isYesterday(date)) {
    return "Yesterday";
  }

  if (isThisWeek(date)) {
    return format(date, "EEE");
  }

  return format(date, "MMM d");
}

export function formatDurationLabel(seconds: number | null | undefined) {
  if (!seconds || seconds <= 0) {
    return null;
  }

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function getMessageTypeForFile(file: File): ChatMessage["type"] {
  const normalizedType = file.type.toLowerCase();
  const normalizedName = file.name.toLowerCase();

  if (normalizedType.startsWith("image/")) {
    return "IMAGE";
  }

  if (normalizedType.startsWith("video/")) {
    return "VIDEO";
  }

  if (
    normalizedType.startsWith("audio/") ||
    /\.(aac|m4a|mp3|ogg|opus|wav|webm)$/i.test(normalizedName)
  ) {
    return "AUDIO";
  }

  return "DOCUMENT";
}

export function getGroupedState(previousMessage: ChatMessage | null, nextMessage: ChatMessage | null, message: ChatMessage) {
  const groupedWithPrevious =
    Boolean(previousMessage) &&
    previousMessage?.senderId === message.senderId &&
    differenceInMinutes(new Date(message.createdAt), new Date(previousMessage.createdAt)) < 5;

  const groupedWithNext =
    Boolean(nextMessage) &&
    nextMessage?.senderId === message.senderId &&
    differenceInMinutes(new Date(nextMessage.createdAt), new Date(message.createdAt)) < 5;

  return {
    groupedWithPrevious,
    groupedWithNext,
  };
}

export function mergeMessage(current: ChatMessage[], next: ChatMessage) {
  const existingIndex = current.findIndex((message) => message.id === next.id);
  if (existingIndex === -1) {
    return [...current, next].sort((left, right) => +new Date(left.createdAt) - +new Date(right.createdAt));
  }

  return current.map((message) => (message.id === next.id ? mergeMessageState(message, next) : message));
}

export function mergeMessageState(current: ChatMessage, incoming: ChatMessage) {
  const incomingIsAtLeastCurrent = isLaterDate(incoming.updatedAt, current.updatedAt);
  const base = incomingIsAtLeastCurrent ? { ...current, ...incoming } : { ...incoming, ...current };
  const reads = mergeMessageReads(current.reads, incoming.reads);
  const metadata = mergeMessageMetadata(current.metadata ?? {}, incoming.metadata ?? {});
  const deletedAt = pickLaterDate(current.deletedAt, incoming.deletedAt);
  const editedAt = pickLaterDate(current.editedAt, incoming.editedAt);
  const expiresAt = pickLaterDate(current.expiresAt, incoming.expiresAt);

  return {
    ...base,
    metadata,
    reads,
    readsCount: Math.max(current.readsCount ?? 0, incoming.readsCount ?? 0, reads.length),
    isReadByViewer: current.isReadByViewer || incoming.isReadByViewer,
    playedByViewer: current.playedByViewer || incoming.playedByViewer,
    deliveryStatus: maxDeliveryStatus(current.deliveryStatus, incoming.deliveryStatus),
    isDeleted: current.isDeleted || incoming.isDeleted,
    deletedAt,
    editedAt,
    expiresAt,
    clientStatus: incoming.clientStatus ?? (incomingIsAtLeastCurrent ? undefined : current.clientStatus),
  } satisfies ChatMessage;
}

export function getDisplayName(chat: ChatDetail, currentUserId: string) {
  if (chat.type !== "PRIVATE") {
    return chat.name;
  }

  return chat.members.find((member) => member.userId !== currentUserId)?.user.username ?? chat.name;
}

export function getPresenceLabel(
  chat: ChatDetail,
  currentUserId: string,
  typingUsers: string[],
  connected: boolean,
) {
  if (!connected) {
    if (chat.type === "PRIVATE") {
      return "offline";
    }

    return `${Math.max(chat.members.length - 1, 1)} members`;
  }

  if (typingUsers.length > 0) {
    return typingUsers.length === 1 ? `${typingUsers[0]} is typing...` : `${typingUsers.length} people are typing...`;
  }

  if (chat.type === "PRIVATE") {
    const otherMember = chat.members.find((member) => member.userId !== currentUserId)?.user;
    if (!otherMember) {
      return "connected";
    }

    if (otherMember.isOnline) {
      return "online";
    }

    if (otherMember.lastActive) {
      const lastActiveDate = new Date(otherMember.lastActive);
      const ageMs = Date.now() - lastActiveDate.getTime();
      if (!Number.isFinite(ageMs) || ageMs < 60_000) {
        return "last seen just now";
      }

      return `last seen ${formatDistanceToNowStrict(lastActiveDate, { addSuffix: true })}`;
    }

    return "offline";
  }

  const onlineCount = chat.members.filter((member) => member.userId !== currentUserId && member.user.isOnline).length;
  return onlineCount > 0 ? `${onlineCount} online` : `${Math.max(chat.members.length - 1, 1)} members`;
}

export function buildLocalPreferenceKey(chatId: string, key: string) {
  return `nb:chat:${chatId}:${key}`;
}

export function getMediaEntries(messages: ChatMessage[]) {
  return messages.filter((message) => message.mediaUrl && message.type !== "SYSTEM");
}

export function getLinkEntries(messages: ChatMessage[]) {
  return messages.flatMap((message) => {
    const matches = (message.content ?? "").match(/https?:\/\/\S+/g);
    return matches ? matches.map((value) => ({ messageId: message.id, value })) : [];
  });
}

export function getDocumentEntries(messages: ChatMessage[]) {
  return messages.filter((message) => message.type === "DOCUMENT" && message.mediaUrl);
}
