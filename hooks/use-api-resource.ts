"use client";

import { startTransition, useCallback, useEffect, useSyncExternalStore, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api/client";
import { maxDeliveryStatus } from "@/components/chats/chat-room-types";
import {
  OFFLINE_STORES,
  offlineStoreClear,
  offlineStoreDelete,
  offlineStoreGetAllByIndex,
  offlineStorePut,
} from "@/lib/offline/database";

type UseApiResourceOptions<T> = {
  enabled?: boolean;
  initialData?: T | null;
};

const resourceCache = new Map<string, unknown>();
const resourceListeners = new Map<string, Set<() => void>>();
const resourceChangeListeners = new Set<(path: string | null) => void>();
const resourceRequests = new Map<string, Promise<unknown>>();
const persistedResourceCache = new Map<string, PersistedApiResource>();
const resourceHydrationPromises = new Map<string, Promise<void>>();
const LEGACY_PERSISTED_RESOURCE_PREFIX = "nb:api-resource:v1:";
const PERSISTED_RESOURCE_PREFIX = "nb:api-resource:v2:";
const MAX_PERSISTED_RESOURCE_BYTES = 350_000;
const API_RESOURCE_SCHEMA_VERSION = 1;
const PERSISTED_RESOURCE_PATTERNS = [
  /^\/chats(?:[/?]|$)/,
  /^\/posts\/feed(?:[/?]|$)/,
  /^\/reels\/feed(?:[/?]|$)/,
  /^\/updates\/feed(?:[/?]|$)/,
  /^\/wallet(?:[/?]|$)/,
  /^\/calls\/history(?:[/?]|$)/,
  /^\/notifications(?:[/?]|$)/,
  /^\/friends(?:[/?]|$)/,
  /^\/followers(?:[/?]|$)/,
  /^\/following(?:[/?]|$)/,
  /^\/communities(?:[/?]|$)/,
  /^\/settings\/me(?:[/?]|$)/,
  /^\/users\/me(?:[/?]|$)/,
  /^\/users\/[^/]+(?:[/?]|$)/,
];

let resourceCacheScope = "anonymous";

type PersistedApiResource = {
  key: string;
  scope: string;
  path: string;
  schemaVersion: number;
  savedAt: number;
  data: unknown;
};

type CachedChatItem = {
    id: string;
    unreadCount?: number;
    lastActivityAt?: string | null;
    preview?: {
      text: string;
      senderLabel: string | null;
    };
    lastMessage?: {
      id: string;
      createdAt: string;
      metadata?: Record<string, unknown>;
      readsCount?: number;
      deliveryStatus?: "sent" | "delivered" | "read" | null;
      isDeleted?: boolean;
    } | null;
};

type CachedChatCollection = {
  items?: CachedChatItem[];
};

type ReconciledCollectionItem = {
  id: string;
  createdAt?: string;
  updatedAt?: string;
  startedAt?: string;
  isRead?: boolean;
  viewed?: boolean;
  status?: string;
  readsCount?: number;
  reactionsCount?: number;
  commentsCount?: number;
  starsCount?: number;
  likesCount?: number;
  viewsCount?: number;
  [key: string]: unknown;
};

type ReconciledCollection = {
  items?: ReconciledCollectionItem[];
  [key: string]: unknown;
};

const RECONCILED_COLLECTION_PATTERNS = [
  /^\/notifications(?:\?|$)/,
  /^\/updates\/feed(?:\?|$)/,
  /^\/posts\/feed(?:\?|$)/,
  /^\/reels\/feed(?:\?|$)/,
  /^\/calls\/history(?:\?|$)/,
];

const CALL_STATUS_RANK: Record<string, number> = {
  ONGOING: 0,
  MISSED: 1,
  REJECTED: 1,
  CANCELLED: 1,
  COMPLETED: 2,
};
const NOTIFICATION_CENTER_TYPES = new Set(["FRIEND_REQUEST", "FRIEND_ACCEPTED", "FRIEND_REJECTED", "SYSTEM"]);

function getScopedCacheKey(path: string) {
  return `${resourceCacheScope}:${path}`;
}

function shouldPersistApiResource(path: string) {
  return PERSISTED_RESOURCE_PATTERNS.some((pattern) => pattern.test(path));
}

function mergeStringArray(left: unknown, right: unknown) {
  return Array.from(
    new Set([
      ...(Array.isArray(left) ? left.filter((value): value is string => typeof value === "string") : []),
      ...(Array.isArray(right) ? right.filter((value): value is string => typeof value === "string") : []),
    ]),
  );
}

function isNewerOrSame(left: string | null | undefined, right: string | null | undefined) {
  if (!left) {
    return false;
  }

  if (!right) {
    return true;
  }

  return +new Date(left) >= +new Date(right);
}

function isStrictlyNewer(left: string | null | undefined, right: string | null | undefined) {
  if (!left) {
    return false;
  }

  if (!right) {
    return true;
  }

  return +new Date(left) > +new Date(right);
}

function getCollectionItemVersion(item: ReconciledCollectionItem) {
  return item.updatedAt ?? item.createdAt ?? item.startedAt ?? null;
}

function getCollectionSortTime(item: ReconciledCollectionItem) {
  return +(new Date(item.createdAt ?? item.startedAt ?? item.updatedAt ?? 0));
}

function maxNumericField(current: unknown, incoming: unknown) {
  if (typeof current !== "number" && typeof incoming !== "number") {
    return undefined;
  }

  return Math.max(typeof current === "number" ? current : 0, typeof incoming === "number" ? incoming : 0);
}

function maxCallStatus(current: unknown, incoming: unknown) {
  if (typeof current !== "string") {
    return typeof incoming === "string" ? incoming : undefined;
  }

  if (typeof incoming !== "string") {
    return current;
  }

  return (CALL_STATUS_RANK[incoming] ?? 0) >= (CALL_STATUS_RANK[current] ?? 0) ? incoming : current;
}

function mergeChatLastMessage(current: CachedChatItem["lastMessage"], incoming: CachedChatItem["lastMessage"]) {
  if (!current) {
    return incoming ?? null;
  }

  if (!incoming) {
    return current;
  }

  if (current.id !== incoming.id) {
    return isNewerOrSame(current.createdAt, incoming.createdAt) ? current : incoming;
  }

  const metadata = {
    ...(current.metadata ?? {}),
    ...(incoming.metadata ?? {}),
    deliveredTo: mergeStringArray(current.metadata?.deliveredTo, incoming.metadata?.deliveredTo),
    playedBy: mergeStringArray(current.metadata?.playedBy, incoming.metadata?.playedBy),
  };

  return {
    ...current,
    ...incoming,
    metadata,
    readsCount: Math.max(current.readsCount ?? 0, incoming.readsCount ?? 0),
    deliveryStatus: maxDeliveryStatus(current.deliveryStatus ?? null, incoming.deliveryStatus ?? null),
    isDeleted: Boolean(current.isDeleted || incoming.isDeleted),
  };
}

function shouldReconcileCollection(path: string) {
  return RECONCILED_COLLECTION_PATTERNS.some((pattern) => pattern.test(path));
}

function mergeReconciledCollectionItem(
  path: string,
  current: ReconciledCollectionItem,
  incoming: ReconciledCollectionItem,
) {
  const incomingIsNewer = isStrictlyNewer(getCollectionItemVersion(incoming), getCollectionItemVersion(current));
  const base = incomingIsNewer ? { ...current, ...incoming } : { ...incoming, ...current };
  const socialFeedItem = path.startsWith("/posts/") || path.startsWith("/reels/");

  return {
    ...base,
    isRead:
      typeof current.isRead === "boolean" || typeof incoming.isRead === "boolean"
        ? Boolean(current.isRead || incoming.isRead)
        : base.isRead,
    viewed:
      typeof current.viewed === "boolean" || typeof incoming.viewed === "boolean"
        ? Boolean(current.viewed || incoming.viewed)
        : base.viewed,
    status: path.startsWith("/calls/history") ? maxCallStatus(current.status, incoming.status) : base.status,
    readsCount: maxNumericField(current.readsCount, incoming.readsCount),
    reactionsCount: socialFeedItem ? base.reactionsCount : maxNumericField(current.reactionsCount, incoming.reactionsCount),
    commentsCount: socialFeedItem ? base.commentsCount : maxNumericField(current.commentsCount, incoming.commentsCount),
    starsCount: socialFeedItem ? base.starsCount : maxNumericField(current.starsCount, incoming.starsCount),
    likesCount: socialFeedItem ? base.likesCount : maxNumericField(current.likesCount, incoming.likesCount),
    bookmarksCount: socialFeedItem ? base.bookmarksCount : maxNumericField(current.bookmarksCount, incoming.bookmarksCount),
    repostsCount: socialFeedItem ? base.repostsCount : maxNumericField(current.repostsCount, incoming.repostsCount),
    shareCount: socialFeedItem ? base.shareCount : maxNumericField(current.shareCount, incoming.shareCount),
    viewsCount: maxNumericField(current.viewsCount, incoming.viewsCount),
  };
}

function mergeReconciledCollectionWithCache(path: string, current: unknown, incoming: unknown) {
  if (!shouldReconcileCollection(path) || !current || !incoming) {
    return incoming;
  }

  const currentCollection = current as ReconciledCollection;
  const incomingCollection = incoming as ReconciledCollection;
  if (!Array.isArray(currentCollection.items) || !Array.isArray(incomingCollection.items)) {
    return incoming;
  }

  const currentItems = path.startsWith("/notifications")
    ? currentCollection.items.filter((item) => typeof item.type === "string" && NOTIFICATION_CENTER_TYPES.has(item.type))
    : currentCollection.items;
  const incomingItems = path.startsWith("/notifications")
    ? incomingCollection.items.filter((item) => typeof item.type === "string" && NOTIFICATION_CENTER_TYPES.has(item.type))
    : incomingCollection.items;
  const currentById = new Map(currentItems.map((item) => [item.id, item]));
  const incomingIds = new Set(incomingItems.map((item) => item.id));
  const incomingNewestVersion = incomingItems.reduce<string | null>((latest, item) => {
    const version = getCollectionItemVersion(item);
    return isNewerOrSame(version, latest) ? version : latest;
  }, null);
  const mergedItems = incomingItems.map((incomingItem) => {
    const currentItem = currentById.get(incomingItem.id);
    return currentItem ? mergeReconciledCollectionItem(path, currentItem, incomingItem) : incomingItem;
  });
  const currentOnlyFreshItems = currentItems.filter((item) => {
    if (incomingIds.has(item.id)) {
      return false;
    }

    return isNewerOrSame(getCollectionItemVersion(item), incomingNewestVersion);
  });

  return {
    ...incomingCollection,
    items: [...mergedItems, ...currentOnlyFreshItems].sort((left, right) => getCollectionSortTime(right) - getCollectionSortTime(left)),
  };
}

function mergeFetchedResourceWithCache(path: string, current: unknown, incoming: unknown) {
  if (shouldReconcileCollection(path)) {
    return mergeReconciledCollectionWithCache(path, current, incoming);
  }

  if (!/^\/chats(?:\?|$)/.test(path) || !current || !incoming) {
    return incoming;
  }

  const currentCollection = current as CachedChatCollection;
  const incomingCollection = incoming as CachedChatCollection;
  if (!Array.isArray(currentCollection.items) || !Array.isArray(incomingCollection.items)) {
    return incoming;
  }

  const currentById = new Map(currentCollection.items.map((chat) => [chat.id, chat]));
  return {
    ...incomingCollection,
    items: incomingCollection.items.map((incomingChat) => {
      const currentChat = currentById.get(incomingChat.id);
      if (!currentChat) {
        return incomingChat;
      }

      const lastMessage = mergeChatLastMessage(currentChat.lastMessage, incomingChat.lastMessage);
      const currentLastMessageWins =
        currentChat.lastMessage &&
        incomingChat.lastMessage &&
        currentChat.lastMessage.id !== incomingChat.lastMessage.id &&
        lastMessage?.id === currentChat.lastMessage.id;

      return {
        ...incomingChat,
        lastActivityAt: isNewerOrSame(currentChat.lastActivityAt, incomingChat.lastActivityAt)
          ? currentChat.lastActivityAt
          : incomingChat.lastActivityAt,
        unreadCount: currentLastMessageWins
          ? currentChat.unreadCount
          : currentChat.lastMessage?.id === incomingChat.lastMessage?.id
            ? Math.min(currentChat.unreadCount ?? 0, incomingChat.unreadCount ?? 0)
            : incomingChat.unreadCount,
        preview: currentLastMessageWins ? currentChat.preview : incomingChat.preview,
        lastMessage,
      };
    }),
  };
}

function getPersistedResourceKey(path: string) {
  return `${PERSISTED_RESOURCE_PREFIX}${encodeURIComponent(resourceCacheScope)}:${encodeURIComponent(path)}`;
}

function notifyAllApiResourceListeners() {
  resourceListeners.forEach((listeners) => {
    listeners.forEach((listener) => listener());
  });
  resourceChangeListeners.forEach((listener) => listener(null));
}

export function setApiResourceCacheScope(scope: string | null) {
  const nextScope = scope ?? "anonymous";
  if (nextScope === resourceCacheScope) {
    void hydratePersistedApiResources(nextScope);
    return;
  }

  resourceCacheScope = nextScope;
  resourceCache.clear();
  resourceRequests.clear();
  persistedResourceCache.clear();
  notifyAllApiResourceListeners();
  void hydratePersistedApiResources(nextScope);
}

function readPersistedApiResource<T>(path: string) {
  if (!shouldPersistApiResource(path)) {
    return null;
  }

  return (persistedResourceCache.get(getPersistedResourceKey(path))?.data as T | undefined) ?? null;
}

function persistApiResource(path: string, value: unknown) {
  if (typeof window === "undefined" || !shouldPersistApiResource(path)) {
    return;
  }

  try {
    const key = getPersistedResourceKey(path);
    if (value === null) {
      persistedResourceCache.delete(key);
      void offlineStoreDelete(OFFLINE_STORES.apiResources, key).catch(() => undefined);
      return;
    }

    const serialized = JSON.stringify({
      savedAt: Date.now(),
      data: value,
    });

    if (serialized.length > MAX_PERSISTED_RESOURCE_BYTES) {
      persistedResourceCache.delete(key);
      void offlineStoreDelete(OFFLINE_STORES.apiResources, key).catch(() => undefined);
      return;
    }

    const record = {
      key,
      scope: resourceCacheScope,
      path,
      schemaVersion: API_RESOURCE_SCHEMA_VERSION,
      savedAt: Date.now(),
      data: value,
    } satisfies PersistedApiResource;
    persistedResourceCache.set(key, record);
    void offlineStorePut(OFFLINE_STORES.apiResources, record).catch(() => undefined);
  } catch {
    // Ignore persistence failures and fall back to in-memory cache only.
  }
}

function migrateLegacyPersistedApiResources(scope: string) {
  if (typeof window === "undefined") {
    return [] as PersistedApiResource[];
  }

  const migrated: PersistedApiResource[] = [];
  const scopedPrefix = `${PERSISTED_RESOURCE_PREFIX}${encodeURIComponent(scope)}:`;
  const keysToRemove: string[] = [];

  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key) {
      continue;
    }
    if (key.startsWith(LEGACY_PERSISTED_RESOURCE_PREFIX)) {
      keysToRemove.push(key);
      continue;
    }
    if (!key.startsWith(scopedPrefix)) {
      continue;
    }

    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as { savedAt?: number; data?: unknown }) : null;
      if (!parsed || !Object.prototype.hasOwnProperty.call(parsed, "data")) {
        keysToRemove.push(key);
        continue;
      }

      const path = decodeURIComponent(key.slice(scopedPrefix.length));
      migrated.push({
        key,
        scope,
        path,
        schemaVersion: API_RESOURCE_SCHEMA_VERSION,
        savedAt: parsed.savedAt ?? Date.now(),
        data: parsed.data,
      });
      keysToRemove.push(key);
    } catch {
      keysToRemove.push(key);
    }
  }

  keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  return migrated;
}

function hydratePersistedApiResources(scope: string) {
  const existing = resourceHydrationPromises.get(scope);
  if (existing) {
    return existing;
  }

  const hydration = (async () => {
    const migrated = migrateLegacyPersistedApiResources(scope);
    await Promise.all(
      migrated.map((record) =>
        offlineStorePut(OFFLINE_STORES.apiResources, record).catch(() => undefined),
      ),
    );
    const records = await offlineStoreGetAllByIndex<PersistedApiResource>(
      OFFLINE_STORES.apiResources,
      "scope",
      scope,
    ).catch(() => migrated);
    if (resourceCacheScope !== scope) {
      return;
    }

    for (const record of records) {
      if (
        record.schemaVersion !== API_RESOURCE_SCHEMA_VERSION ||
        !shouldPersistApiResource(record.path)
      ) {
        void offlineStoreDelete(OFFLINE_STORES.apiResources, record.key).catch(() => undefined);
        continue;
      }
      persistedResourceCache.set(record.key, record);
      resourceCache.set(`${scope}:${record.path}`, record.data);
    }
    notifyAllApiResourceListeners();
  })().finally(() => {
    resourceHydrationPromises.delete(scope);
  });

  resourceHydrationPromises.set(scope, hydration);
  return hydration;
}

export function hydrateApiResourceCache() {
  return hydratePersistedApiResources(resourceCacheScope);
}

function fetchApiResource<T>(path: string) {
  const cacheKey = getScopedCacheKey(path);
  const existingRequest = resourceRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest as Promise<T>;
  }

  const nextRequest = apiFetch<T>(path).finally(() => {
    resourceRequests.delete(cacheKey);
  });

  resourceRequests.set(cacheKey, nextRequest);
  return nextRequest;
}

function notifyApiResourceListeners(path: string) {
  resourceListeners.get(path)?.forEach((listener) => listener());
  resourceChangeListeners.forEach((listener) => listener(path));
}

function subscribeToApiResource(path: string, listener: () => void) {
  const listeners = resourceListeners.get(path) ?? new Set<() => void>();
  listeners.add(listener);
  resourceListeners.set(path, listeners);

  return () => {
    const nextListeners = resourceListeners.get(path);
    if (!nextListeners) {
      return;
    }

    nextListeners.delete(listener);
    if (nextListeners.size === 0) {
      resourceListeners.delete(path);
    }
  };
}

export function subscribeToApiResourceChanges(listener: (path: string | null) => void) {
  resourceChangeListeners.add(listener);
  return () => {
    resourceChangeListeners.delete(listener);
  };
}

function getTrackedApiResourcePaths() {
  const scopedPrefix = `${resourceCacheScope}:`;
  const paths = new Set<string>(resourceListeners.keys());

  resourceCache.forEach((_value, key) => {
    if (key.startsWith(scopedPrefix)) {
      paths.add(key.slice(scopedPrefix.length));
    }
  });

  resourceRequests.forEach((_value, key) => {
    if (key.startsWith(scopedPrefix)) {
      paths.add(key.slice(scopedPrefix.length));
    }
  });

  return Array.from(paths);
}

export function getApiResourceCache<T>(path: string) {
  const cacheKey = getScopedCacheKey(path);
  const inMemory = resourceCache.get(cacheKey) as T | undefined;
  if (inMemory !== undefined) {
    return inMemory;
  }

  const persisted = readPersistedApiResource<T>(path);
  if (persisted !== null) {
    resourceCache.set(cacheKey, persisted);
    return persisted;
  }

  return null;
}

export function setApiResourceCache<T>(
  path: string,
  value: T | null,
  options: { reconcileSnapshot?: boolean } = {},
) {
  const cacheKey = getScopedCacheKey(path);
  if (value === null) {
    resourceCache.delete(cacheKey);
    persistApiResource(path, null);
    notifyApiResourceListeners(path);
    return;
  }

  const nextValue = options.reconcileSnapshot
    ? (mergeFetchedResourceWithCache(path, resourceCache.get(cacheKey), value) as T)
    : value;
  resourceCache.set(cacheKey, nextValue);
  persistApiResource(path, nextValue);
  notifyApiResourceListeners(path);
}

export function mutateApiResourceCache<T>(path: string, updater: (current: T | null) => T | null) {
  const currentValue = getApiResourceCache<T>(path);
  const nextValue = updater(currentValue);
  if (Object.is(nextValue, currentValue)) {
    return nextValue;
  }

  setApiResourceCache(path, nextValue);
  return nextValue;
}

export function mutateApiResourceCachesMatching<T>(
  predicate: (path: string) => boolean,
  updater: (path: string, current: T | null) => T | null,
) {
  getTrackedApiResourcePaths()
    .filter(predicate)
    .forEach((path) => {
      mutateApiResourceCache<T>(path, (current) => updater(path, current));
    });
}

export async function revalidateApiResource<T>(path: string) {
  const nextData = await fetchApiResource<T>(path);
  setApiResourceCache(path, nextData, { reconcileSnapshot: true });
  return nextData;
}

export async function revalidateApiResourcesMatching(predicate: (path: string) => boolean) {
  const paths = getTrackedApiResourcePaths().filter(predicate);
  await Promise.all(paths.map((path) => revalidateApiResource(path).catch(() => undefined)));
}

export function clearApiResourceCache() {
  resourceCache.clear();
  resourceRequests.clear();
  persistedResourceCache.clear();
  void offlineStoreClear(OFFLINE_STORES.apiResources).catch(() => undefined);
  if (typeof window !== "undefined") {
    const keysToRemove: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(PERSISTED_RESOURCE_PREFIX) || key?.startsWith(LEGACY_PERSISTED_RESOURCE_PREFIX)) {
        keysToRemove.push(key);
      }
    }

    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  }
  notifyAllApiResourceListeners();
}

export function useApiResource<T>(path: string, options: UseApiResourceOptions<T> = {}) {
  const subscribe = useCallback((listener: () => void) => subscribeToApiResource(path, listener), [path]);
  const getSnapshot = useCallback(
    () => getApiResourceCache<T>(path) ?? options.initialData ?? null,
    [options.initialData, path],
  );
  const data = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const hasCachedData = getSnapshot() !== null;
  const [version, setVersion] = useState(0);
  const [requestState, setRequestState] = useState<{
    path: string;
    loading: boolean;
    error: ApiError | null;
  }>({
    path,
    loading: options.enabled !== false && !hasCachedData,
    error: null,
  });

  const setData = useCallback(
    (nextValue: T | null | ((current: T | null) => T | null)) => {
      const currentValue = getApiResourceCache<T>(path) ?? options.initialData ?? null;
      const resolvedValue =
        typeof nextValue === "function" ? (nextValue as (current: T | null) => T | null)(currentValue) : nextValue;
      setApiResourceCache(path, resolvedValue);
    },
    [options.initialData, path],
  );

  useEffect(() => {
    if (options.enabled === false) {
      return;
    }

    let cancelled = false;

    fetchApiResource<T>(path)
      .then((nextData) => {
        if (!cancelled) {
          setApiResourceCache(path, nextData, { reconcileSnapshot: true });
          startTransition(() => {
            setRequestState({
              path,
              loading: false,
              error: null,
            });
          });
        }
      })
      .catch((nextError) => {
        if (!cancelled) {
          const shouldKeepRenderingCachedData =
            nextError instanceof ApiError &&
            nextError.status === 0 &&
            (getApiResourceCache<T>(path) ?? options.initialData ?? null) !== null;

          startTransition(() => {
            setRequestState({
              path,
              loading: false,
              error: shouldKeepRenderingCachedData ? null : (nextError as ApiError),
            });
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [options.enabled, options.initialData, path, setData, version]);

  const loading =
    options.enabled === false
      ? false
      : requestState.path === path
        ? requestState.loading
        : !hasCachedData;
  const error = requestState.path === path ? requestState.error : null;
  const refresh = useCallback(() => {
    const nextLoading = options.enabled !== false && !getSnapshot();
    startTransition(() => {
      setRequestState({
        path,
        loading: nextLoading,
        error: null,
      });
    });
    setVersion((current) => current + 1);
  }, [getSnapshot, options.enabled, path]);

  return {
    data,
    error,
    loading,
    refresh,
    setData,
    hasCachedData,
  };
}
