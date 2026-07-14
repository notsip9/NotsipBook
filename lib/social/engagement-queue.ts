"use client";

import { mutateApiResourceCache } from "@/hooks/use-api-resource";

export type FeedLikeEntity = "post" | "reel";

export type QueuedFeedLikeAction = {
  key: string;
  entity: FeedLikeEntity;
  id: string;
  toggleCount: number;
  updatedAt: string;
};

type FeedLikeEventDetail = {
  entity: FeedLikeEntity;
  item: unknown;
};

type LikeableItem = {
  id: string;
  liked: boolean;
  likesCount: number;
};

const QUEUED_FEED_LIKES_KEY = "nb:feed-like-actions:v1";
const FEED_LIKE_SYNC_EVENT = "nb:feed-like-sync";
const POST_FEED_CACHE_PATHS = ["/posts/feed", "/posts/feed?limit=12", "/posts/feed?limit=100"] as const;

function readJson<T>(key: string) {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    if (value === null) {
      window.localStorage.removeItem(key);
      return;
    }

    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore persistence failures and keep the visible UI responsive.
  }
}

function emitFeedLikeSync(detail: FeedLikeEventDetail) {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new CustomEvent<FeedLikeEventDetail>(FEED_LIKE_SYNC_EVENT, { detail }));
}

function updatePostFeedCache(post: unknown) {
  if (!post || typeof post !== "object" || !("id" in post)) {
    return;
  }

  for (const path of POST_FEED_CACHE_PATHS) {
    mutateApiResourceCache<{ items: Array<Record<string, unknown>> }>(path, (current) =>
      current
        ? {
            ...current,
            items: current.items.map((entry) =>
              entry.id === (post as { id: string }).id
                ? ({ ...entry, ...(post as Record<string, unknown>) })
                : entry,
            ),
          }
        : current,
    );
  }
}

export function toggleLikeState<T extends LikeableItem>(item: T) {
  const nextLiked = !item.liked;
  return {
    ...item,
    liked: nextLiked,
    likesCount: Math.max(0, item.likesCount + (nextLiked ? 1 : -1)),
  };
}

export function readQueuedFeedLikeActions() {
  return readJson<QueuedFeedLikeAction[]>(QUEUED_FEED_LIKES_KEY) ?? [];
}

function writeQueuedFeedLikeActions(actions: QueuedFeedLikeAction[]) {
  writeJson(QUEUED_FEED_LIKES_KEY, actions);
}

export function enqueueQueuedFeedLikeToggle(entity: FeedLikeEntity, id: string) {
  const key = `${entity}:${id}`;
  const current = readQueuedFeedLikeActions();
  const existing = current.find((entry) => entry.key === key);

  if (existing) {
    writeQueuedFeedLikeActions(
      current.map((entry) =>
        entry.key === key
          ? {
              ...entry,
              toggleCount: entry.toggleCount + 1,
              updatedAt: new Date().toISOString(),
            }
          : entry,
      ),
    );
    return;
  }

  writeQueuedFeedLikeActions([
    ...current,
    {
      key,
      entity,
      id,
      toggleCount: 1,
      updatedAt: new Date().toISOString(),
    },
  ]);
}

export function removeQueuedFeedLikeAction(key: string) {
  writeQueuedFeedLikeActions(readQueuedFeedLikeActions().filter((entry) => entry.key !== key));
}

export function applySyncedFeedLikeResult(entity: FeedLikeEntity, item: unknown) {
  if (entity === "post") {
    updatePostFeedCache(item);
  }

  emitFeedLikeSync({ entity, item });
}

export function subscribeToFeedLikeSync(listener: (detail: FeedLikeEventDetail) => void) {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<FeedLikeEventDetail>;
    listener(customEvent.detail);
  };

  window.addEventListener(FEED_LIKE_SYNC_EVENT, handler);
  return () => {
    window.removeEventListener(FEED_LIKE_SYNC_EVENT, handler);
  };
}
