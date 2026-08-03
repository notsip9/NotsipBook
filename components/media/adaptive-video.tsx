"use client";

import Hls from "hls.js";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { VideoHTMLAttributes } from "react";
import { getMediaAccessTokenSnapshot } from "@/lib/api/media-access";
import { useMediaAccessUrl } from "@/lib/api/use-media-access-url";
import { warmMediaCache } from "@/lib/media/cache";

const HLS_PATTERN = /\.m3u8($|[?#])/i;

type AdaptiveVideoProps = VideoHTMLAttributes<HTMLVideoElement>;

export const AdaptiveVideo = forwardRef<HTMLVideoElement, AdaptiveVideoProps>(function AdaptiveVideo(
  { src, poster, preload, ...props },
  forwardedRef,
) {
  const internalRef = useRef<HTMLVideoElement | null>(null);
  const resolvedSrc = useMediaAccessUrl(typeof src === "string" ? src : null);
  const resolvedPoster = useMediaAccessUrl(typeof poster === "string" ? poster : null);

  useImperativeHandle(forwardedRef, () => internalRef.current!, []);

  useEffect(() => {
    const video = internalRef.current;
    if (!video || typeof resolvedSrc !== "string" || resolvedSrc.length === 0) {
      return;
    }

    warmMediaCache(resolvedSrc);

    const canUseNativeHls = video.canPlayType("application/vnd.apple.mpegurl") !== "";
    const shouldUseHlsJs = HLS_PATTERN.test(resolvedSrc) && Hls.isSupported() && !canUseNativeHls;

    if (!shouldUseHlsJs) {
      if (video.src !== resolvedSrc) {
        video.src = resolvedSrc;
      }
      return;
    }

    const hls = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      capLevelToPlayerSize: true,
      startFragPrefetch: true,
      maxBufferLength: 18,
      maxMaxBufferLength: 30,
      backBufferLength: 20,
      manifestLoadingTimeOut: 8_000,
      fragLoadingTimeOut: 12_000,
      xhrSetup(xhr, url) {
        xhr.withCredentials = true;
        const token = getMediaAccessTokenSnapshot().token;
        if (!token || typeof window === "undefined") {
          return;
        }

        try {
          const resolvedUrl = new URL(url, window.location.href);
          if (!resolvedUrl.pathname.startsWith("/storage/")) {
            return;
          }

          resolvedUrl.searchParams.set("nb_media_token", token);
          xhr.open("GET", resolvedUrl.toString(), true);
        } catch {
          // Keep the default HLS request when URL rewriting is not possible.
        }
      },
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal) {
        return;
      }

      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        hls.startLoad();
        return;
      }

      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        hls.recoverMediaError();
        return;
      }

      hls.destroy();
      if (video.src !== resolvedSrc) {
        video.src = resolvedSrc;
      }
    });

    hls.loadSource(resolvedSrc);
    hls.attachMedia(video);

    return () => {
      hls.destroy();
    };
  }, [resolvedSrc]);

  return (
    <video
      ref={internalRef}
      src={typeof resolvedSrc === "string" && !HLS_PATTERN.test(resolvedSrc) ? resolvedSrc : undefined}
      poster={resolvedPoster ?? undefined}
      preload={preload ?? "metadata"}
      {...props}
    />
  );
});
