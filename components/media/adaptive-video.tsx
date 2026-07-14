"use client";

import Hls from "hls.js";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { VideoHTMLAttributes } from "react";
import { getMediaAccessTokenSnapshot } from "@/lib/api/media-access";
import { warmMediaCache } from "@/lib/media/cache";

const HLS_PATTERN = /\.m3u8($|[?#])/i;

type AdaptiveVideoProps = VideoHTMLAttributes<HTMLVideoElement>;

export const AdaptiveVideo = forwardRef<HTMLVideoElement, AdaptiveVideoProps>(function AdaptiveVideo(
  { src, preload, ...props },
  forwardedRef,
) {
  const internalRef = useRef<HTMLVideoElement | null>(null);

  useImperativeHandle(forwardedRef, () => internalRef.current!, []);

  useEffect(() => {
    const video = internalRef.current;
    if (!video || typeof src !== "string" || src.length === 0) {
      return;
    }

    warmMediaCache(src);

    const canUseNativeHls = video.canPlayType("application/vnd.apple.mpegurl") !== "";
    const shouldUseHlsJs = HLS_PATTERN.test(src) && Hls.isSupported() && !canUseNativeHls;

    if (!shouldUseHlsJs) {
      if (video.src !== src) {
        video.src = src;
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
      if (video.src !== src) {
        video.src = src;
      }
    });

    hls.loadSource(src);
    hls.attachMedia(video);

    return () => {
      hls.destroy();
    };
  }, [src]);

  return <video ref={internalRef} src={typeof src === "string" && HLS_PATTERN.test(src) ? undefined : src} preload={preload ?? "metadata"} {...props} />;
});
