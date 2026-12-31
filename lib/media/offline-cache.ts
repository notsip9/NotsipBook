"use client";

import { isEmbeddedTokenAuthEnabled } from "@/lib/api/runtime";
import {
  OFFLINE_STORES,
  offlineStoreDelete,
  offlineStoreGet,
  offlineStoreGetAll,
  offlineStorePut,
} from "@/lib/offline/database";

const MEDIA_STORE = OFFLINE_STORES.mediaCache;
const MEDIA_CACHE_SCOPE = "media";
const MAX_MEDIA_CACHE_BYTES = 150 * 1024 * 1024;
const PRUNE_TARGET_BYTES = Math.floor(MAX_MEDIA_CACHE_BYTES * 0.8);
const MAX_SINGLE_MEDIA_BYTES = 50 * 1024 * 1024;
const MEDIA_TOKEN_PARAM = "nb_media_token";
const inFlightFetches = new Map<string, Promise<Blob | null>>();
const pendingWrites = new Map<string, Promise<void>>();

type CachedMediaRecord = {
  key: string;
  scope: string;
  savedAt: number;
  size: number;
  type: string;
  blob: Blob;
};

function getMediaCacheKey(resolvedUrl: string) {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const url = new URL(resolvedUrl, window.location.origin);
    if (!/^https?:$/i.test(url.protocol)) {
      return null;
    }

    if (!url.pathname.startsWith("/storage/") && !url.pathname.startsWith("/api/v1/media/")) {
      return null;
    }

    url.searchParams.delete(MEDIA_TOKEN_PARAM);
    url.searchParams.sort();
    return `${url.origin}${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

export async function readCachedMediaBlob(key: string) {
  try {
    const record = await offlineStoreGet<CachedMediaRecord>(MEDIA_STORE, key);
    if (!record?.blob || record.blob.size === 0) {
      return null;
    }
    return record.blob;
  } catch {
    return null;
  }
}

async function pruneMediaCache() {
  const records = await offlineStoreGetAll<CachedMediaRecord>(MEDIA_STORE).catch(() => []);
  const totalBytes = records.reduce(
    (total, record) => total + (record.size || record.blob?.size || 0),
    0,
  );
  if (totalBytes <= MAX_MEDIA_CACHE_BYTES) {
    return;
  }

  const oldestFirst = [...records].sort((left, right) => left.savedAt - right.savedAt);
  let remainingBytes = totalBytes;
  for (const record of oldestFirst) {
    if (remainingBytes <= PRUNE_TARGET_BYTES) {
      break;
    }

    remainingBytes -= record.size || record.blob?.size || 0;
    await offlineStoreDelete(MEDIA_STORE, record.key).catch(() => undefined);
  }
}

async function writeCachedMediaBlob(key: string, blob: Blob) {
  if (!blob.size || blob.size > MAX_SINGLE_MEDIA_BYTES) {
    return;
  }

  const previousWrite = pendingWrites.get(key) ?? Promise.resolve();
  const nextWrite = previousWrite
    .catch(() => undefined)
    .then(async () => {
      try {
        await offlineStorePut(MEDIA_STORE, {
          key,
          scope: MEDIA_CACHE_SCOPE,
          savedAt: Date.now(),
          size: blob.size,
          type: blob.type || "application/octet-stream",
          blob,
        } satisfies CachedMediaRecord);
        await pruneMediaCache();
      } catch {
        // Media caching is best-effort and must never block rendering.
      }
    })
    .finally(() => {
      if (pendingWrites.get(key) === nextWrite) {
        pendingWrites.delete(key);
      }
    });

  pendingWrites.set(key, nextWrite);
  await nextWrite;
}

async function fetchAndCacheMediaBlob(resolvedUrl: string, key: string) {
  const existingFetch = inFlightFetches.get(key);
  if (existingFetch) {
    return existingFetch;
  }

  const request = (async (): Promise<Blob | null> => {
    try {
      const response = await fetch(resolvedUrl, {
        cache: "no-store",
        credentials: isEmbeddedTokenAuthEnabled() ? "omit" : "include",
      });
      if (!response.ok) {
        return null;
      }

      const declaredLength = Number(response.headers.get("content-length") ?? "0");
      if (Number.isFinite(declaredLength) && declaredLength > MAX_SINGLE_MEDIA_BYTES) {
        return null;
      }

      const rawBlob = await response.blob();
      if (!rawBlob.size || rawBlob.size > MAX_SINGLE_MEDIA_BYTES) {
        return null;
      }

      const headerType = response.headers.get("content-type") ?? "";
      const blob =
        !rawBlob.type && headerType
          ? new Blob([rawBlob], { type: headerType })
          : rawBlob;
      await writeCachedMediaBlob(key, blob);
      return blob;
    } catch {
      return null;
    }
  })();

  inFlightFetches.set(key, request);
  void request.finally(() => {
    if (inFlightFetches.get(key) === request) {
      inFlightFetches.delete(key);
    }
  });
  return request;
}

export function resolveCachedMediaSource(resolvedUrl: string) {
  return {
    key: getMediaCacheKey(resolvedUrl),
    read: readCachedMediaBlob,
    fetchAndCache: fetchAndCacheMediaBlob,
  };
}
