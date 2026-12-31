"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { resolveCachedMediaSource } from "@/lib/media/offline-cache";
import {
  getMediaAccessVersionSnapshot,
  resolveMediaAccessUrl,
  subscribeToMediaAccess,
} from "@/lib/api/media-access";

export function useMediaAccessUrl(url: string | null | undefined) {
  const mediaAccessVersion = useSyncExternalStore(
    subscribeToMediaAccess,
    getMediaAccessVersionSnapshot,
    getMediaAccessVersionSnapshot,
  );
  const resolvedUrl = url ? resolveMediaAccessUrl(url) : url;
  const [cachedMedia, setCachedMedia] = useState<{
    sourceUrl: string;
    objectUrl: string;
  } | null>(null);

  useEffect(() => {
    if (!resolvedUrl) {
      return;
    }

    const mediaSource = resolveCachedMediaSource(resolvedUrl);
    if (!mediaSource.key) {
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    const showBlob = (blob: Blob) => {
      if (cancelled) {
        return;
      }

      const nextObjectUrl = URL.createObjectURL(blob);
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      objectUrl = nextObjectUrl;
      setCachedMedia({
        sourceUrl: resolvedUrl,
        objectUrl: nextObjectUrl,
      });
    };

    void (async () => {
      const cachedBlob = await mediaSource.read(mediaSource.key);
      if (cachedBlob) {
        showBlob(cachedBlob);
        return;
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }

      const fetchedBlob = await mediaSource.fetchAndCache(resolvedUrl, mediaSource.key);
      if (!fetchedBlob) {
        return;
      }

      // Videos are cached for the next open, but we avoid swapping the active
      // <video> source mid-load; images and voice notes switch immediately.
      if (fetchedBlob.type.startsWith("video/")) {
        return;
      }

      showBlob(fetchedBlob);
    })();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [mediaAccessVersion, resolvedUrl]);

  return cachedMedia && cachedMedia.sourceUrl === resolvedUrl
    ? cachedMedia.objectUrl
    : resolvedUrl;
}
