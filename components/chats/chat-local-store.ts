"use client";

import {
  OFFLINE_STORES,
  type OfflineStoreName,
  offlineStoreClear,
  offlineStoreDelete,
  offlineStoreGetAllByIndex,
  offlineStorePut,
} from "@/lib/offline/database";
import { ChatDetail, ChatMessage, mergeMessage, PaginationMeta } from "./chat-room-types";

const LEGACY_CHAT_SNAPSHOT_PREFIX = "nb:chat-snapshot:v1:";
const LEGACY_CHAT_OUTBOX_PREFIX = "nb:chat-outbox:v1:";
const LEGACY_CHAT_ACTION_QUEUE_KEY = "nb:chat-actions:v1";
const CHAT_SNAPSHOT_PREFIX = "nb:chat-snapshot:v2:";
const CHAT_OUTBOX_PREFIX = "nb:chat-outbox:v2:";
const CHAT_ACTION_QUEUE_PREFIX = "nb:chat-actions:v2:";
const MAX_SNAPSHOT_MESSAGES = 600;
const messageToChatIndex = new Map<string, string>();
const chatMessageIdsIndex = new Map<string, Set<string>>();
const chatSnapshotListeners = new Map<string, Set<(snapshot: ChatConversationSnapshot | null) => void>>();
const chatLocalMemory = new Map<string, unknown>();
const chatHydrationPromises = new Map<string, Promise<void>>();
let chatLocalStoreScope = "anonymous";

type PersistedChatRecord = {
  key: string;
  scope: string;
  savedAt: number;
  value: unknown;
};

export type ChatConversationSnapshot = {
  chat: ChatDetail | null;
  messages: ChatMessage[];
  pagination: PaginationMeta | null;
  initialUnreadMessageId: string | null;
  savedAt: number;
};

export type QueuedTextMessage = {
  tempId: string;
  content: string;
  replyToId: string | null;
  createdAt: string;
  expiresAt: string | null;
};

export type QueuedChatAction =
  | {
      id: string;
      type: "delete-for-me";
      chatId: string;
      messageId: string;
      queuedAt: string;
    }
  | {
      id: string;
      type: "delete-for-everyone";
      chatId: string;
      messageId: string;
      queuedAt: string;
    };

function readJson<T>(key: string) {
  return (chatLocalMemory.get(key) as T | undefined) ?? null;
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") {
    return;
  }

  const storeName = getStoreForKey(key);
  if (!storeName) {
    return;
  }
  if (value === null) {
    chatLocalMemory.delete(key);
    void offlineStoreDelete(storeName, key).catch(() => undefined);
    return;
  }

  chatLocalMemory.set(key, value);
  void offlineStorePut(storeName, {
    key,
    scope: chatLocalStoreScope,
    savedAt: Date.now(),
    value,
  } satisfies PersistedChatRecord).catch(() => undefined);
}

function getEncodedScope() {
  return encodeURIComponent(chatLocalStoreScope);
}

function getSnapshotScopedPrefix() {
  return `${CHAT_SNAPSHOT_PREFIX}${getEncodedScope()}:`;
}

function getOutboxScopedPrefix() {
  return `${CHAT_OUTBOX_PREFIX}${getEncodedScope()}:`;
}

function getSnapshotKey(chatId: string) {
  return `${getSnapshotScopedPrefix()}${encodeURIComponent(chatId)}`;
}

function getOutboxKey(chatId: string) {
  return `${getOutboxScopedPrefix()}${encodeURIComponent(chatId)}`;
}

function getActionQueueKey() {
  return `${CHAT_ACTION_QUEUE_PREFIX}${getEncodedScope()}`;
}

function getStoreForKey(key: string): OfflineStoreName | null {
  if (key.startsWith(CHAT_SNAPSHOT_PREFIX)) {
    return OFFLINE_STORES.chatSnapshots;
  }
  if (key.startsWith(CHAT_OUTBOX_PREFIX)) {
    return OFFLINE_STORES.chatOutboxes;
  }
  if (key.startsWith(CHAT_ACTION_QUEUE_PREFIX)) {
    return OFFLINE_STORES.chatActions;
  }
  return null;
}

function migrateLegacyChatLocalStore(scope: string) {
  if (typeof window === "undefined") {
    return [] as Array<{ storeName: OfflineStoreName; record: PersistedChatRecord }>;
  }

  const keysToRemove: string[] = [];
  const migrated: Array<{ storeName: OfflineStoreName; record: PersistedChatRecord }> = [];
  const encodedScope = encodeURIComponent(scope);
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (
      key === LEGACY_CHAT_ACTION_QUEUE_KEY ||
      key?.startsWith(LEGACY_CHAT_SNAPSHOT_PREFIX) ||
      key?.startsWith(LEGACY_CHAT_OUTBOX_PREFIX)
    ) {
      keysToRemove.push(key);
    }
    if (
      key?.startsWith(`${CHAT_SNAPSHOT_PREFIX}${encodedScope}:`) ||
      key?.startsWith(`${CHAT_OUTBOX_PREFIX}${encodedScope}:`) ||
      key === `${CHAT_ACTION_QUEUE_PREFIX}${encodedScope}`
    ) {
      const storeName = getStoreForKey(key);
      try {
        const raw = window.localStorage.getItem(key);
        if (storeName && raw) {
          migrated.push({
            storeName,
            record: {
              key,
              scope,
              savedAt: Date.now(),
              value: JSON.parse(raw) as unknown,
            },
          });
        }
      } catch {
        // Invalid legacy entries are discarded.
      }
      keysToRemove.push(key);
    }
  }

  keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  return migrated;
}

function hydrateChatLocalStoreScope(scope: string) {
  const existing = chatHydrationPromises.get(scope);
  if (existing) {
    return existing;
  }

  const hydration = (async () => {
    const migrated = migrateLegacyChatLocalStore(scope);
    await Promise.all(
      migrated.map(({ storeName, record }) =>
        offlineStorePut(storeName, record).catch(() => undefined),
      ),
    );
    const records = (
      await Promise.all(
        [
          OFFLINE_STORES.chatSnapshots,
          OFFLINE_STORES.chatOutboxes,
          OFFLINE_STORES.chatActions,
        ].map((storeName) =>
          offlineStoreGetAllByIndex<PersistedChatRecord>(
            storeName,
            "scope",
            scope,
          ).catch(() => []),
        ),
      )
    ).flat();
    if (chatLocalStoreScope !== scope) {
      return;
    }

    records.forEach((record) => chatLocalMemory.set(record.key, record.value));
    const snapshotPrefix = getSnapshotScopedPrefix();
    records
      .filter((record) => record.key.startsWith(snapshotPrefix))
      .forEach((record) => {
        const chatId = decodeURIComponent(record.key.slice(snapshotPrefix.length));
        const snapshot = record.value as ChatConversationSnapshot;
        reindexChatSnapshot(chatId, snapshot);
        notifyChatConversationSnapshotListeners(chatId, snapshot);
      });
  })().finally(() => {
    chatHydrationPromises.delete(scope);
  });

  chatHydrationPromises.set(scope, hydration);
  return hydration;
}

export function setChatLocalStoreScope(scope: string | null) {
  const nextScope = scope ?? "anonymous";
  if (nextScope === chatLocalStoreScope) {
    void hydrateChatLocalStoreScope(nextScope);
    return;
  }

  chatLocalStoreScope = nextScope;
  chatLocalMemory.clear();
  messageToChatIndex.clear();
  chatMessageIdsIndex.clear();
  chatSnapshotListeners.forEach((listeners) => {
      listeners.forEach((listener) => listener(null));
  });
  void hydrateChatLocalStoreScope(nextScope);
}

export function hydrateChatLocalStore() {
  return hydrateChatLocalStoreScope(chatLocalStoreScope);
}

function notifyChatConversationSnapshotListeners(chatId: string, snapshot: ChatConversationSnapshot | null) {
  chatSnapshotListeners.get(chatId)?.forEach((listener) => listener(snapshot));
}

export function subscribeToChatConversationSnapshot(
  chatId: string,
  listener: (snapshot: ChatConversationSnapshot | null) => void,
) {
  const listeners = chatSnapshotListeners.get(chatId) ?? new Set<(snapshot: ChatConversationSnapshot | null) => void>();
  listeners.add(listener);
  chatSnapshotListeners.set(chatId, listeners);

  return () => {
    const currentListeners = chatSnapshotListeners.get(chatId);
    if (!currentListeners) {
      return;
    }

    currentListeners.delete(listener);
    if (currentListeners.size === 0) {
      chatSnapshotListeners.delete(chatId);
    }
  };
}

function reindexChatSnapshot(chatId: string, snapshot: Pick<ChatConversationSnapshot, "messages"> | null) {
  const previousIds = chatMessageIdsIndex.get(chatId);
  if (previousIds) {
    previousIds.forEach((messageId) => {
      if (messageToChatIndex.get(messageId) === chatId) {
        messageToChatIndex.delete(messageId);
      }
    });
  }

  if (!snapshot) {
    chatMessageIdsIndex.delete(chatId);
    return;
  }

  const nextIds = new Set(snapshot.messages.map((message) => message.id));
  chatMessageIdsIndex.set(chatId, nextIds);
  nextIds.forEach((messageId) => {
    messageToChatIndex.set(messageId, chatId);
  });
}

export function readChatConversationSnapshot(chatId: string) {
  const snapshot = readJson<ChatConversationSnapshot>(getSnapshotKey(chatId));
  if (!snapshot) {
    return null;
  }

  if (typeof snapshot.savedAt !== "number") {
    writeJson(getSnapshotKey(chatId), null);
    return null;
  }

  reindexChatSnapshot(chatId, snapshot);
  return snapshot;
}

export function writeChatConversationSnapshot(
  chatId: string,
  snapshot: Omit<ChatConversationSnapshot, "savedAt"> | null,
) {
  if (!snapshot) {
    reindexChatSnapshot(chatId, null);
    writeJson(getSnapshotKey(chatId), null);
    notifyChatConversationSnapshotListeners(chatId, null);
    return;
  }

  const persistedSnapshot = {
    ...snapshot,
    messages: snapshot.messages.slice(-MAX_SNAPSHOT_MESSAGES),
    savedAt: Date.now(),
  } satisfies ChatConversationSnapshot;

  reindexChatSnapshot(chatId, persistedSnapshot);
  writeJson(getSnapshotKey(chatId), persistedSnapshot);
  notifyChatConversationSnapshotListeners(chatId, persistedSnapshot);
}

export function mutateChatConversationSnapshot(
  chatId: string,
  updater: (current: ChatConversationSnapshot | null) => ChatConversationSnapshot | null,
) {
  const nextValue = updater(readChatConversationSnapshot(chatId));
  if (nextValue) {
    writeChatConversationSnapshot(chatId, {
      chat: nextValue.chat,
      messages: nextValue.messages,
      pagination: nextValue.pagination,
      initialUnreadMessageId: nextValue.initialUnreadMessageId,
    });
  } else {
    writeChatConversationSnapshot(chatId, null);
  }
  return nextValue;
}

export function mutateAllChatConversationSnapshots(
  updater: (chatId: string, current: ChatConversationSnapshot) => ChatConversationSnapshot | null,
) {
  if (typeof window === "undefined") {
    return;
  }

  const scopedPrefix = getSnapshotScopedPrefix();
  const chatIds = Array.from(chatLocalMemory.keys())
    .filter((key) => key.startsWith(scopedPrefix))
    .map((key) => decodeURIComponent(key.slice(scopedPrefix.length)));

  chatIds.forEach((chatId) => {
    const current = readChatConversationSnapshot(chatId);
    if (!current) {
      return;
    }

    mutateChatConversationSnapshot(chatId, () => updater(chatId, current));
  });
}

export function hasChatConversationMessage(chatId: string, messageId: string) {
  const indexedChatId = messageToChatIndex.get(messageId);
  if (indexedChatId === chatId) {
    return true;
  }

  const snapshot = readChatConversationSnapshot(chatId);
  return Boolean(snapshot?.messages.some((message) => message.id === messageId));
}

export function upsertChatConversationMessage(chatId: string, message: ChatMessage) {
  return mutateChatConversationSnapshot(chatId, (current) => ({
    chat: current?.chat ?? null,
    messages: mergeMessage(current?.messages ?? [], message),
    pagination: current?.pagination ?? null,
    initialUnreadMessageId: current?.initialUnreadMessageId ?? null,
    savedAt: current?.savedAt ?? Date.now(),
  }));
}

export function updateChatConversationMessage(
  chatId: string,
  messageId: string,
  updater: (message: ChatMessage) => ChatMessage,
) {
  return mutateChatConversationSnapshot(chatId, (current) => {
    if (!current) {
      return current;
    }

    const nextMessages = current.messages.map((message) =>
      message.id === messageId ? updater(message) : message,
    );

    return {
      ...current,
      messages: nextMessages,
    };
  });
}

export function updateChatConversationMessageById(
  messageId: string,
  updater: (message: ChatMessage) => ChatMessage,
) {
  if (typeof window === "undefined") {
    return false;
  }

  const indexedChatId = messageToChatIndex.get(messageId);
  if (indexedChatId) {
    const snapshot = readChatConversationSnapshot(indexedChatId);
    if (snapshot?.messages.some((message) => message.id === messageId)) {
      updateChatConversationMessage(indexedChatId, messageId, updater);
      return true;
    }

    messageToChatIndex.delete(messageId);
  }

  const scopedPrefix = getSnapshotScopedPrefix();
  for (const key of chatLocalMemory.keys()) {
    if (!key?.startsWith(scopedPrefix)) {
      continue;
    }

    const chatId = decodeURIComponent(key.slice(scopedPrefix.length));
    const snapshot = readChatConversationSnapshot(chatId);
    if (!snapshot?.messages.some((message) => message.id === messageId)) {
      continue;
    }

    updateChatConversationMessage(chatId, messageId, updater);
    return true;
  }

  return false;
}

export function setChatConversationDetail(chatId: string, chat: ChatDetail | null) {
  return mutateChatConversationSnapshot(chatId, (current) => ({
    chat,
    messages: current?.messages ?? [],
    pagination: current?.pagination ?? null,
    initialUnreadMessageId: current?.initialUnreadMessageId ?? null,
    savedAt: current?.savedAt ?? Date.now(),
  }));
}

export function readAllChatConversationSnapshots() {
  if (typeof window === "undefined") {
    return [];
  }

  const snapshots: ChatConversationSnapshot[] = [];

  const scopedPrefix = getSnapshotScopedPrefix();
  for (const key of chatLocalMemory.keys()) {
    if (!key?.startsWith(scopedPrefix)) {
      continue;
    }

    const chatId = decodeURIComponent(key.slice(scopedPrefix.length));
    const snapshot = readChatConversationSnapshot(chatId);
    if (snapshot) {
      snapshots.push(snapshot);
    }
  }

  return snapshots.sort((left, right) => right.savedAt - left.savedAt);
}

export function readQueuedTextMessages(chatId: string) {
  return readJson<QueuedTextMessage[]>(getOutboxKey(chatId)) ?? [];
}

export function writeQueuedTextMessages(chatId: string, entries: QueuedTextMessage[]) {
  writeJson(getOutboxKey(chatId), entries);
}

export function enqueueQueuedTextMessage(chatId: string, entry: QueuedTextMessage) {
  const current = readQueuedTextMessages(chatId).filter((queued) => queued.tempId !== entry.tempId);
  current.push(entry);
  writeQueuedTextMessages(chatId, current);
}

export function removeQueuedTextMessage(chatId: string, tempId: string) {
  writeQueuedTextMessages(
    chatId,
    readQueuedTextMessages(chatId).filter((entry) => entry.tempId !== tempId),
  );
}

export function readQueuedChatActions() {
  return readJson<QueuedChatAction[]>(getActionQueueKey()) ?? [];
}

function writeQueuedChatActions(actions: QueuedChatAction[]) {
  writeJson(getActionQueueKey(), actions);
}

export function enqueueQueuedChatAction(action: QueuedChatAction) {
  const current = readQueuedChatActions().filter((entry) => entry.id !== action.id);
  current.push(action);
  writeQueuedChatActions(current);
}

export function removeQueuedChatAction(actionId: string) {
  writeQueuedChatActions(readQueuedChatActions().filter((entry) => entry.id !== actionId));
}

export function clearChatLocalStore() {
  chatLocalMemory.clear();
  messageToChatIndex.clear();
  chatMessageIdsIndex.clear();
  void Promise.all([
    offlineStoreClear(OFFLINE_STORES.chatSnapshots),
    offlineStoreClear(OFFLINE_STORES.chatOutboxes),
    offlineStoreClear(OFFLINE_STORES.chatActions),
  ]).catch(() => undefined);

  if (typeof window === "undefined") {
    return;
  }

  const keysToRemove: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (
      key === LEGACY_CHAT_ACTION_QUEUE_KEY ||
      key?.startsWith(CHAT_ACTION_QUEUE_PREFIX) ||
      key?.startsWith(CHAT_SNAPSHOT_PREFIX) ||
      key?.startsWith(CHAT_OUTBOX_PREFIX) ||
      key?.startsWith(LEGACY_CHAT_SNAPSHOT_PREFIX) ||
      key?.startsWith(LEGACY_CHAT_OUTBOX_PREFIX)
    ) {
      keysToRemove.push(key);
    }
  }

  keysToRemove.forEach((key) => window.localStorage.removeItem(key));
}
