"use client";

const MEDIA_CACHE_NAME = "notsipbook-media-v3";
const warmedMediaSources = new Set<string>();
const IMAGE_CACHE_PATTERN = /\.(avif|bmp|gif|heic|heif|jpe?g|png|svg|webp)(\?|#|$)/i;
const HLS_PLAYLIST_PATTERN = /\.m3u8(\?|#|$)/i;

function shouldWarmMediaSource(src: string) {
  return IMAGE_CACHE_PATTERN.test(src) || HLS_PLAYLIST_PATTERN.test(src);
}

export function warmMediaCache(src: string) {
  if (
    typeof window === "undefined" ||
    !src ||
    !("caches" in window) ||
    warmedMediaSources.has(src) ||
    !shouldWarmMediaSource(src)
  ) {
    return;
  }

  warmedMediaSources.add(src);

  const primeCache = async () => {
    try {
      const cache = await window.caches.open(MEDIA_CACHE_NAME);
      const request = new Request(src, {
        credentials: "include",
      });
      const existing = await cache.match(request);
      if (existing) {
        return;
      }

      const response = await fetch(request);
      if (response.ok) {
        await cache.put(request, response.clone());
      } else {
        warmedMediaSources.delete(src);
      }
    } catch {
      warmedMediaSources.delete(src);
    }
  };

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(() => {
      void primeCache();
    }, { timeout: 2_000 });
    return;
  }

  globalThis.setTimeout(() => {
    void primeCache();
  }, 600);
}

export function warmMediaCacheBatch(urls: Array<string | null | undefined>) {
  urls.forEach((url) => {
    if (typeof url === "string" && url.length > 0) {
      warmMediaCache(url);
    }
  });
}
