"use client";

import {
  hasChatConversationMessage,
  mutateAllChatConversationSnapshots,
  mutateChatConversationSnapshot,
  readChatConversationSnapshot,
  upsertChatConversationMessage,
  updateChatConversationMessage,
} from "@/components/chats/chat-local-store";
import type { ChatDetail, ChatMessage } from "@/components/chats/chat-room-types";
import {
  applyMessageDeliveredReceipt,
  applyMessageReadReceipt,
  computeOutgoingDeliveryStatus,
  maxDeliveryStatus,
} from "@/components/chats/chat-room-types";
import {
  mutateApiResourceCache,
  mutateApiResourceCachesMatching,
  revalidateApiResource,
  revalidateApiResourcesMatching,
} from "@/hooks/use-api-resource";
import { normalizeResponsePayload } from "@/lib/api/normalize-response";

type ChatCollection = {
  items: ChatSummary[];
  meta?: unknown;
};

type PresencePayload = {
  userId: string;
  online: boolean;
  lastActive?: string | null;
};

type ChatSummary = {
  id: string;
  type: "PRIVATE" | "GROUP" | "COMMUNITY";
  name?: string;
  unreadCount: number;
  pinned: boolean;
  pinnedAt?: string | null;
  muted: boolean;
  lastActivityAt: string | null;
  updatedAt?: string;
  preview: {
    text: string;
    senderLabel: string | null;
  };
  lastMessage: {
    id: string;
    type: ChatMessage["type"];
    content: string | null;
    metadata: Record<string, unknown>;
    senderId: string;
    sender: {
      username: string;
    };
    createdAt: string;
    isDeleted: boolean;
    readsCount: number;
    deliveryStatus: ChatMessage["deliveryStatus"];
  } | null;
  members: Array<{
    userId: string;
    role?: "ADMIN" | "MEMBER";
    user: {
      id?: string;
      username: string;
      profilePictureUrl: string | null;
      isOnline: boolean;
      lastActive?: string | null;
    };
  }>;
};

type ChatDetailCache = {
  chat?: ChatDetail | null;
};

type NotificationCacheItem = {
  id: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  data: Record<string, string | null>;
  actor: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  } | null;
};

type NotificationCache = {
  items: NotificationCacheItem[];
};

const NOTIFICATION_CENTER_TYPES = new Set(["FRIEND_REQUEST", "FRIEND_ACCEPTED", "FRIEND_REJECTED", "SYSTEM"]);

type FriendRequestCacheItem = {
  id: string;
  requester: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
  createdAt: string;
};

type FriendRequestsCache = {
  incoming: FriendRequestCacheItem[];
  outgoing?: Array<{
    id: string;
    receiver?: {
      id: string;
    };
  }>;
  meta?: unknown;
};

type FriendGraphPayload = {
  reason?: "request_sent" | "request_accepted" | "request_rejected" | "request_cancelled" | "friend_removed";
  friendshipId?: string;
  requesterId?: string;
  receiverId?: string;
  userId?: string;
  at?: string;
};

type FriendCache = {
  items: Array<{
    id: string;
    username: string;
    profilePictureUrl: string | null;
    isOnline: boolean;
  }>;
  meta?: unknown;
};

type UserPreviewCache = {
  user?: {
    id: string;
    isOnline?: boolean;
    lastActive?: string | null;
  };
  stats?: unknown;
  relationship?: unknown;
};

type UpdateCache = {
  items: Array<Record<string, any>>;
  meta?: unknown;
};

type PostFeedCache = {
  items: Array<Record<string, any>>;
  meta?: unknown;
};

const scheduledRevalidations = new Map<string, number>();

function scheduleRevalidation(key: string, callback: () => Promise<unknown>, delayMs = 650) {
  if (typeof window === "undefined") {
    void callback().catch(() => undefined);
    return;
  }

  const existing = scheduledRevalidations.get(key);
  if (existing) {
    window.clearTimeout(existing);
  }

  const timeout = window.setTimeout(() => {
    scheduledRevalidations.delete(key);
    void callback().catch(() => undefined);
  }, delayMs);
  scheduledRevalidations.set(key, timeout);
}

function schedulePathRevalidation(path: string, delayMs = 650) {
  scheduleRevalidation(`path:${path}`, () => revalidateApiResource(path), delayMs);
}

function scheduleMatchingRevalidation(key: string, predicate: (path: string) => boolean, delayMs = 650) {
  scheduleRevalidation(`match:${key}`, () => revalidateApiResourcesMatching(predicate), delayMs);
}

function sortChats(chats: ChatSummary[]) {
  return [...chats].sort((left, right) => {
    if (left.pinned !== right.pinned) {
      return left.pinned ? -1 : 1;
    }

    if (left.pinned && right.pinned) {
      return +new Date(right.pinnedAt ?? 0) - +new Date(left.pinnedAt ?? 0);
    }

    return +new Date(right.lastActivityAt ?? right.updatedAt ?? 0) - +new Date(left.lastActivityAt ?? left.updatedAt ?? 0);
  });
}

function mergeStringArray(left: unknown, right: unknown) {
  return Array.from(
    new Set([
      ...(Array.isArray(left) ? left.filter((value): value is string => typeof value === "string") : []),
      ...(Array.isArray(right) ? right.filter((value): value is string => typeof value === "string") : []),
    ]),
  );
}

function mergeLastMessageMetadata(
  current: Record<string, unknown> | null | undefined,
  incoming: Record<string, unknown> | null | undefined,
) {
  const currentMetadata = current ?? {};
  const incomingMetadata = incoming ?? {};
  return {
    ...currentMetadata,
    ...incomingMetadata,
    deliveredTo: mergeStringArray(currentMetadata.deliveredTo, incomingMetadata.deliveredTo),
    playedBy: mergeStringArray(currentMetadata.playedBy, incomingMetadata.playedBy),
  };
}

function pickLaterPresenceTimestamp(current: string | null | undefined, incoming: string | null | undefined) {
  if (!incoming) {
    return current ?? null;
  }

  if (!current) {
    return incoming;
  }

  return +new Date(incoming) > +new Date(current) ? incoming : current;
}

function buildPreviewFromMessage(message: ChatMessage, chatType: ChatSummary["type"]) {
  const metadata = message.metadata ?? {};
  const displayType = typeof metadata.displayType === "string" ? metadata.displayType : null;
  let text: string;

  if (message.isDeleted) {
    text = "Message deleted";
  } else if (displayType === "wallet_transfer") {
    text = "Money transfer";
  } else if (displayType === "call") {
    text = typeof message.content === "string" ? message.content : "Call";
  } else if (displayType === "poll") {
    text = message.content ?? "Poll";
  } else if (displayType === "status_reply") {
    text = "Replied to your status";
  } else if (message.type === "IMAGE") {
    text = "Photo";
  } else if (message.type === "VIDEO") {
    text = "Video";
  } else if (message.type === "AUDIO") {
    text = "Voice message";
  } else if (message.type === "DOCUMENT") {
    text = typeof metadata.filename === "string" ? metadata.filename : "Document";
  } else {
    text = (message.content ?? "Message").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim().slice(0, 32) || "Message";
  }

  return {
    text,
    senderLabel: chatType !== "PRIVATE" ? message.sender.username : null,
  };
}

function getNextUnreadCountForMessage(
  currentUnreadCount: number,
  message: ChatMessage,
  viewerId: string,
  activeChatId: string | null,
  mode: "incoming" | "outgoing" | "reaction",
  alreadyKnown: boolean,
) {
  const isIncomingFromOtherUser = message.senderId !== viewerId;
  const shouldIncrementUnread =
    mode === "incoming" &&
    isIncomingFromOtherUser &&
    activeChatId !== message.chatId &&
    !alreadyKnown &&
    !message.isReadByViewer;

  if (message.senderId === viewerId || mode === "outgoing") {
    return currentUnreadCount;
  }

  if (activeChatId === message.chatId) {
    return 0;
  }

  return shouldIncrementUnread ? currentUnreadCount + 1 : currentUnreadCount;
}

function syncChatSnapshotSummaryFromMessage(
  message: ChatMessage,
  viewerId: string,
  activeChatId: string | null,
  mode: "incoming" | "outgoing" | "reaction",
  alreadyKnown: boolean,
) {
  mutateChatConversationSnapshot(message.chatId, (current) => {
    if (!current?.chat) {
      return current;
    }

    const lastSnapshotMessage = current.messages[current.messages.length - 1] ?? null;
    const messageIsAtLeastCurrent =
      !lastSnapshotMessage ||
      lastSnapshotMessage.id === message.id ||
      +new Date(message.createdAt) >= +new Date(lastSnapshotMessage.createdAt);
    const shouldUpdatePreview = messageIsAtLeastCurrent && (mode !== "reaction" || lastSnapshotMessage?.id === message.id);

    return {
      ...current,
      initialUnreadMessageId: activeChatId === message.chatId ? null : current.initialUnreadMessageId,
      chat: {
        ...current.chat,
        unreadCount: getNextUnreadCountForMessage(
          current.chat.unreadCount,
          message,
          viewerId,
          activeChatId,
          mode,
          alreadyKnown,
        ),
        lastActivityAt:
          !current.chat.lastActivityAt || +new Date(message.createdAt) >= +new Date(current.chat.lastActivityAt)
            ? message.createdAt
            : current.chat.lastActivityAt,
        preview: shouldUpdatePreview ? buildPreviewFromMessage(message, current.chat.type) : current.chat.preview,
      },
    };
  });
}

export function markChatReadInCaches(chatId: string) {
  mutateChatConversationSnapshot(chatId, (current) =>
    current?.chat
      ? {
          ...current,
          initialUnreadMessageId: null,
          chat: {
            ...current.chat,
            unreadCount: 0,
          },
        }
      : current,
  );

  mutateApiResourceCache<ChatCollection>("/chats", (current) =>
    current
      ? {
          ...current,
          items: current.items.map((chat) =>
            chat.id === chatId
              ? {
                  ...chat,
                  unreadCount: 0,
                }
              : chat,
          ),
        }
      : current,
  );
}

function buildChatSummaryFromSnapshotMessage(
  message: ChatMessage,
  viewerId: string,
  activeChatId: string | null,
  mode: "incoming" | "outgoing" | "reaction",
  alreadyKnown: boolean,
) {
  const snapshot = readChatConversationSnapshot(message.chatId);
  const chat = snapshot?.chat;
  if (!chat) {
    return null;
  }

  const lastMessage = {
    id: message.id,
    type: message.type,
    content: message.content,
    metadata: message.metadata,
    senderId: message.senderId,
    sender: {
      username: message.sender.username,
    },
    createdAt: message.createdAt,
    isDeleted: message.isDeleted,
    readsCount: message.readsCount,
    deliveryStatus:
      message.senderId === viewerId
        ? computeOutgoingDeliveryStatus(
            message,
            viewerId,
            chat.members.map((member) => member.userId),
          )
        : null,
  };

  return {
    id: chat.id,
    type: chat.type,
    name: chat.name,
    unreadCount: getNextUnreadCountForMessage(chat.unreadCount, message, viewerId, activeChatId, mode, alreadyKnown),
    pinned: chat.pinned,
    pinnedAt: chat.pinnedAt,
    muted: chat.muted,
    lastActivityAt:
      !chat.lastActivityAt || +new Date(message.createdAt) >= +new Date(chat.lastActivityAt)
        ? message.createdAt
        : chat.lastActivityAt,
    preview: buildPreviewFromMessage(message, chat.type),
    lastMessage,
    members: chat.members.map((member) => ({
      userId: member.userId,
      role: member.role,
      user: {
        id: member.user.id,
        username: member.user.username,
        profilePictureUrl: member.user.profilePictureUrl,
        isOnline: member.user.isOnline,
        lastActive: member.user.lastActive,
      },
    })),
  } satisfies ChatSummary;
}

export function syncRealtimeMessageIntoCaches(message: ChatMessage) {
  const normalizedMessage = normalizeResponsePayload(message);
  const alreadyKnown = hasChatConversationMessage(normalizedMessage.chatId, normalizedMessage.id);
  upsertChatConversationMessage(normalizedMessage.chatId, normalizedMessage);
  return { alreadyKnown };
}

export function syncRealtimeChatListMessageIntoCaches(
  message: ChatMessage,
  viewerId: string,
  activeChatId: string | null,
  mode: "incoming" | "outgoing" | "reaction" = "incoming",
  options: { alreadyKnown?: boolean } = {},
) {
  const normalizedMessage = normalizeResponsePayload(message);
  const alreadyKnown = options.alreadyKnown ?? false;
  let matchedChat = false;

  syncChatSnapshotSummaryFromMessage(normalizedMessage, viewerId, activeChatId, mode, alreadyKnown);

  mutateApiResourceCache<ChatCollection>("/chats", (current) => {
    if (!current) {
      return current;
    }

    const nextItems = current.items.map((chat) => {
      if (chat.id !== normalizedMessage.chatId) {
        return chat;
      }

      matchedChat = true;
      const alreadyApplied = chat.lastMessage?.id === normalizedMessage.id;
      if (mode === "reaction" && !alreadyApplied) {
        return chat;
      }
      const messageIsAtLeastCurrent =
        !chat.lastMessage ||
        alreadyApplied ||
        +new Date(normalizedMessage.createdAt) >= +new Date(chat.lastMessage.createdAt);

      const isActiveChat = activeChatId === chat.id;

      const lastMessageMetadata = alreadyApplied
        ? mergeLastMessageMetadata(chat.lastMessage?.metadata, normalizedMessage.metadata)
        : normalizedMessage.metadata;
      const lastMessage = {
        id: normalizedMessage.id,
        type: normalizedMessage.type,
        content: normalizedMessage.content,
        metadata: lastMessageMetadata,
        senderId: normalizedMessage.senderId,
        sender: {
          username: normalizedMessage.sender.username,
        },
        createdAt: normalizedMessage.createdAt,
        isDeleted: normalizedMessage.isDeleted,
        readsCount: Math.max(chat.lastMessage?.id === normalizedMessage.id ? chat.lastMessage.readsCount : 0, normalizedMessage.readsCount),
        deliveryStatus: maxDeliveryStatus(
          chat.lastMessage?.id === normalizedMessage.id ? chat.lastMessage.deliveryStatus : null,
          normalizedMessage.senderId === viewerId
            ? computeOutgoingDeliveryStatus(
                {
                  ...normalizedMessage,
                  metadata: lastMessageMetadata,
                },
                viewerId,
                chat.members.map((member) => member.userId),
              )
            : null,
        ),
      };

      const nextChat = {
        ...chat,
        lastActivityAt:
          !chat.lastActivityAt || +new Date(normalizedMessage.createdAt) >= +new Date(chat.lastActivityAt)
            ? normalizedMessage.createdAt
            : chat.lastActivityAt,
        unreadCount:
          isActiveChat
            ? 0
            : getNextUnreadCountForMessage(
                chat.unreadCount,
                normalizedMessage,
                viewerId,
                activeChatId,
                mode,
                alreadyApplied || alreadyKnown,
              ),
      };

      if (!messageIsAtLeastCurrent) {
        return nextChat;
      }

      return {
        ...nextChat,
        preview: buildPreviewFromMessage(normalizedMessage, chat.type),
        lastMessage,
      };
    });

    return {
      ...current,
      items: sortChats(nextItems),
    };
  });

  if (!matchedChat) {
    const chatSummary = buildChatSummaryFromSnapshotMessage(
      normalizedMessage,
      viewerId,
      activeChatId,
      mode,
      true,
    );

    if (chatSummary) {
      mutateApiResourceCache<ChatCollection>("/chats", (current) => ({
        ...(current ?? {}),
        items: sortChats([chatSummary, ...(current?.items ?? []).filter((chat) => chat.id !== chatSummary.id)]),
      }));
    }
    schedulePathRevalidation("/chats", 450);
  }
}

export function syncRealtimeReadIntoCaches(
  chatId: string,
  payload: { messageId: string; userId: string; readAt: string },
  viewerId: string,
  getUserSnapshot: (userId: string) => {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  },
) {
  if (payload.userId === viewerId) {
    markChatReadInCaches(chatId);
  }

  mutateChatConversationSnapshot(chatId, (current) => {
    if (!current) {
      return current;
    }

    return {
      ...current,
      messages: current.messages.map((message) =>
        message.id !== payload.messageId
          ? message
          : applyMessageReadReceipt(
              message,
              payload,
              viewerId,
              current.chat?.members.map((member) => member.userId) ?? [viewerId],
              getUserSnapshot,
            ),
      ),
    };
  });
}

export function syncRealtimeChatListReadIntoCaches(
  chatId: string | null | undefined,
  payload: { messageId: string; userId: string; readAt: string },
  viewerId: string,
) {
  if (!chatId) {
    schedulePathRevalidation("/chats", 450);
    return;
  }

  if (payload.userId === viewerId) {
    markChatReadInCaches(chatId);
  }

  mutateApiResourceCache<ChatCollection>("/chats", (current) =>
    current
      ? {
          ...current,
          items: current.items.map((chat) => {
            if (chat.id !== chatId) {
              return chat;
            }

            if (payload.userId === viewerId) {
              return {
                ...chat,
                unreadCount: 0,
              };
            }

            if (!chat.lastMessage || chat.lastMessage.id !== payload.messageId || chat.lastMessage.senderId !== viewerId) {
              return chat;
            }

            return {
              ...chat,
              lastMessage: {
                ...chat.lastMessage,
                deliveryStatus: maxDeliveryStatus(
                  chat.lastMessage.deliveryStatus,
                  computeOutgoingDeliveryStatus(
                    {
                      ...chat.lastMessage,
                      reads: [
                        {
                          userId: payload.userId,
                          readAt: payload.readAt,
                          user: {
                            id: payload.userId,
                            username: "",
                            profilePictureUrl: null,
                          },
                        },
                      ],
                      metadata: chat.lastMessage.metadata,
                    },
                    viewerId,
                    chat.members.map((member) => member.userId),
                  ),
                ),
              },
            };
          }),
        }
      : current,
  );
}

export function syncRealtimeDeliveredIntoCaches(chatId: string, payload: { messageId: string; userIds?: string[] }, viewerId: string) {
  if (!payload.userIds?.some((userId) => userId !== viewerId)) {
    return;
  }

  mutateChatConversationSnapshot(chatId, (current) => {
    if (!current) {
      return current;
    }

    return {
      ...current,
      messages: current.messages.map((message) => {
        if (message.id !== payload.messageId || message.senderId !== viewerId) {
          return message;
        }

        return applyMessageDeliveredReceipt(
          message,
          payload,
          viewerId,
          current.chat?.members.map((member) => member.userId) ?? [viewerId],
        );
      }),
    };
  });
}

export function syncRealtimeChatListDeliveredIntoCaches(
  chatId: string,
  payload: { messageId: string; userIds?: string[] },
  viewerId: string,
) {
  if (!payload.userIds?.some((userId) => userId !== viewerId)) {
    return;
  }

  mutateApiResourceCache<ChatCollection>("/chats", (current) =>
    current
      ? {
          ...current,
          items: current.items.map((chat) => {
            if (!chat.lastMessage || chat.id !== chatId || chat.lastMessage.id !== payload.messageId || chat.lastMessage.senderId !== viewerId) {
              return chat;
            }

            const deliveredTo = Array.isArray(chat.lastMessage.metadata.deliveredTo)
              ? chat.lastMessage.metadata.deliveredTo.filter((value): value is string => typeof value === "string")
              : [];
            const metadata = {
              ...chat.lastMessage.metadata,
              deliveredTo: Array.from(new Set([...deliveredTo, ...(payload.userIds ?? [])])),
            };

            return {
              ...chat,
              lastMessage: {
                ...chat.lastMessage,
                metadata,
                deliveryStatus: maxDeliveryStatus(
                  chat.lastMessage.deliveryStatus,
                  computeOutgoingDeliveryStatus(
                    {
                      ...chat.lastMessage,
                      reads: [],
                      metadata,
                    },
                    viewerId,
                    chat.members.map((member) => member.userId),
                  ),
                ),
              },
            };
          }),
        }
      : current,
  );
}

export function syncRealtimeChatDeletedIntoCaches(chatId: string) {
  mutateApiResourceCache<ChatCollection>("/chats", (current) =>
    current
      ? {
          ...current,
          items: current.items.filter((chat) => chat.id !== chatId),
        }
      : current,
  );
}

export function syncRealtimeChatActivityCaches() {
  schedulePathRevalidation("/chats", 450);
}

function applyPresenceToMembers<T extends { members: Array<{ userId: string; user: { isOnline: boolean; lastActive?: string | null } }> }>(
  chat: T,
  payload: PresencePayload,
) {
  let changed = false;
  const nextMembers = chat.members.map((member) => {
    if (member.userId !== payload.userId) {
      return member;
    }

    const nextLastActive = payload.online
      ? member.user.lastActive
      : pickLaterPresenceTimestamp(member.user.lastActive, payload.lastActive);
    if (member.user.isOnline === payload.online && member.user.lastActive === nextLastActive) {
      return member;
    }

    changed = true;
    return {
      ...member,
      user: {
        ...member.user,
        isOnline: payload.online,
        lastActive: nextLastActive,
      },
    };
  });

  if (!changed) {
    return chat;
  }

  return {
    ...chat,
    members: nextMembers,
  };
}

export function syncRealtimePresenceIntoCaches(payload: PresencePayload) {
  mutateApiResourceCache<ChatCollection>("/chats", (current) =>
    current &&
    (() => {
      let changed = false;
      const items = current.items.map((chat) => {
        const nextChat = applyPresenceToMembers(chat, payload);
        if (nextChat !== chat) {
          changed = true;
        }
        return nextChat;
      });
      return changed ? { ...current, items } : current;
    })(),
  );

  mutateApiResourceCachesMatching<ChatDetailCache>(
    (path) => path.startsWith("/chats/"),
    (_path, current) =>
      current?.chat
        ? (() => {
            const chat = applyPresenceToMembers(current.chat, payload);
            return chat === current.chat ? current : { ...current, chat };
          })()
        : current,
  );

  mutateAllChatConversationSnapshots((_chatId, current) => {
    if (!current.chat) {
      return current;
    }

    const chat = applyPresenceToMembers(current.chat, payload);
    return chat === current.chat ? current : { ...current, chat };
  });

  mutateApiResourceCache<FriendCache>("/friends/list", (current) =>
    current
      ? (() => {
          let changed = false;
          const items = current.items.map((friend) => {
            if (friend.id !== payload.userId || friend.isOnline === payload.online) {
              return friend;
            }

            changed = true;
            return {
              ...friend,
              isOnline: payload.online,
            };
          });
          return changed ? { ...current, items } : current;
        })()
      : current,
  );

  mutateApiResourceCachesMatching<UserPreviewCache>(
    (path) => path.startsWith("/users/"),
    (_path, current) =>
      current?.user?.id === payload.userId
        ? (() => {
            const nextLastActive = payload.online
              ? current.user.lastActive
              : pickLaterPresenceTimestamp(current.user.lastActive, payload.lastActive);
            return current.user.isOnline === payload.online && current.user.lastActive === nextLastActive
              ? current
              : {
                  ...current,
                  user: {
                    ...current.user,
                    isOnline: payload.online,
                    lastActive: nextLastActive,
                  },
                };
          })()
        : current,
  );
}

export function syncRealtimeNotificationIntoCaches(notification: NotificationCacheItem) {
  const normalizedNotification = normalizeResponsePayload(notification);
  if (!NOTIFICATION_CENTER_TYPES.has(normalizedNotification.type)) {
    mutateApiResourceCache<NotificationCache>("/notifications?limit=100", (current) =>
      current
        ? {
            items: current.items.filter((item) => NOTIFICATION_CENTER_TYPES.has(item.type)),
          }
        : current,
    );
    return;
  }

  mutateApiResourceCache<NotificationCache>("/notifications?limit=100", (current) => {
    const items = current?.items ?? [];
    const existing = items.find((entry) => entry.id === normalizedNotification.id);
    const nextItems = existing
      ? items.map((entry) => (entry.id === normalizedNotification.id ? { ...entry, ...normalizedNotification } : entry))
      : [normalizedNotification, ...items];

    return {
      items: nextItems
        .sort((left, right) => +new Date(right.createdAt) - +new Date(left.createdAt))
        .slice(0, 100),
      };
  });
  if (
    normalizedNotification.type === "FRIEND_REQUEST" &&
    typeof normalizedNotification.data.friendshipId === "string" &&
    normalizedNotification.actor
  ) {
    const request: FriendRequestCacheItem = {
      id: normalizedNotification.data.friendshipId,
      requester: {
        id: normalizedNotification.actor.id,
        username: normalizedNotification.actor.username,
        profilePictureUrl: normalizedNotification.actor.profilePictureUrl,
      },
      createdAt: normalizedNotification.createdAt,
    };

    mutateApiResourceCache<FriendRequestsCache>("/friends/requests", (current) => {
      const incoming = current?.incoming ?? [];
      return {
        ...(current ?? {}),
        incoming: [request, ...incoming.filter((entry) => entry.id !== request.id)].sort(
          (left, right) => +new Date(right.createdAt) - +new Date(left.createdAt),
        ),
      };
    });
  }
  schedulePathRevalidation("/notifications?limit=100", 1_200);
}

function removeFriendRequestFromCache(friendshipId: string | undefined) {
  if (!friendshipId) {
    return;
  }

  mutateApiResourceCache<FriendRequestsCache>("/friends/requests", (current) =>
    current
      ? {
          ...current,
          incoming: current.incoming.filter((entry) => entry.id !== friendshipId),
          outgoing: current.outgoing?.filter((entry) => entry.id !== friendshipId),
        }
      : current,
  );
}

export function syncRealtimeFriendGraphInvalidated(payload: FriendGraphPayload = {}) {
  if (payload.reason === "request_accepted" || payload.reason === "request_rejected" || payload.reason === "request_cancelled") {
    removeFriendRequestFromCache(payload.friendshipId);
    if (payload.friendshipId) {
      markFriendRequestNotificationsReadInCache(payload.friendshipId);
    }
  }

  schedulePathRevalidation("/friends/requests", 350);
  schedulePathRevalidation("/friends/list", 350);
  schedulePathRevalidation("/followers", 650);
  schedulePathRevalidation("/following", 650);
  scheduleMatchingRevalidation("friends-suggestions", (path) => path.startsWith("/friends/suggestions"), 450);
  scheduleMatchingRevalidation("user-previews", (path) => path.startsWith("/users/"), 650);
  scheduleMatchingRevalidation("post-feed-follow-state", (path) => path.startsWith("/posts/feed"), 1_000);
  scheduleMatchingRevalidation("reel-feed-follow-state", (path) => path.startsWith("/reels/feed"), 1_000);
}

export function syncRealtimeUpdatePublishedIntoCaches(update: Record<string, any>) {
  const normalizedUpdate = normalizeResponsePayload(update);
  mutateApiResourceCachesMatching<UpdateCache>(
    (path) => path.startsWith("/updates/feed"),
    (_path, current) => {
      const items = current?.items ?? [];
      return {
        ...(current ?? {}),
        items: [normalizedUpdate, ...items.filter((item) => item.id !== normalizedUpdate.id)].sort(
          (left, right) => +new Date(right.createdAt) - +new Date(left.createdAt),
        ),
      };
    },
  );
  mutateApiResourceCache<UpdateCache>("/updates/feed?limit=200", (current) => {
    const items = current?.items ?? [];
    return {
      ...(current ?? {}),
      items: [normalizedUpdate, ...items.filter((item) => item.id !== normalizedUpdate.id)].sort(
        (left, right) => +new Date(right.createdAt) - +new Date(left.createdAt),
      ),
    };
  });
  scheduleMatchingRevalidation("updates-feed", (path) => path.startsWith("/updates/feed"), 1_200);
}

export function syncRealtimeUpdateDeletedIntoCaches(updateId: string) {
  mutateApiResourceCachesMatching<UpdateCache>(
    (path) => path.startsWith("/updates/feed"),
    (_path, current) =>
      current
        ? {
            ...current,
            items: current.items.filter((item) => item.id !== updateId),
          }
        : current,
  );
}

export function syncRealtimePostDeletedIntoCaches(postId: string) {
  mutateApiResourceCachesMatching<PostFeedCache>(
    (path) => path.startsWith("/posts/feed") || path.startsWith("/posts/bookmarks/me"),
    (_path, current) =>
      current
        ? {
            ...current,
            items: current.items.filter((item) => item.id !== postId),
          }
        : current,
  );
}

export function syncRealtimeReelDeletedIntoCaches(reelId: string) {
  mutateApiResourceCachesMatching<PostFeedCache>(
    (path) => path.startsWith("/reels/feed"),
    (_path, current) =>
      current
        ? {
            ...current,
            items: current.items.filter((item) => item.id !== reelId),
          }
        : current,
  );
}

export function syncRealtimeMediaProcessedIntoCaches() {
  scheduleMatchingRevalidation("media-processed-posts", (path) => path.startsWith("/posts/feed"), 750);
  scheduleMatchingRevalidation("media-processed-reels", (path) => path.startsWith("/reels/feed"), 750);
  scheduleMatchingRevalidation("media-processed-updates", (path) => path.startsWith("/updates/feed"), 750);
}

export function syncRealtimeCallCaches() {
  schedulePathRevalidation("/calls/history", 450);
}

export function markNotificationReadInCache(notificationId: string) {
  mutateApiResourceCache<NotificationCache>("/notifications?limit=100", (current) =>
    current
      ? {
          items: current.items.map((item) =>
            item.id === notificationId
              ? {
                  ...item,
                  isRead: true,
                }
              : item,
          ),
        }
      : current,
  );
}

export function markFriendRequestNotificationsReadInCache(friendshipId: string) {
  mutateApiResourceCache<NotificationCache>("/notifications?limit=100", (current) =>
    current
      ? {
          items: current.items.map((item) =>
            item.type === "FRIEND_REQUEST" && item.data.friendshipId === friendshipId
              ? {
                  ...item,
                  isRead: true,
                }
              : item,
          ),
        }
      : current,
  );
}

export function markAllNotificationsReadInCache() {
  mutateApiResourceCache<NotificationCache>("/notifications?limit=100", (current) =>
    current
      ? {
          items: current.items.map((item) => ({
            ...item,
            isRead: true,
          })),
        }
      : current,
  );
}
