"use client";

import * as Sentry from "@sentry/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Pause, Play } from "lucide-react";
import { normalizeMediaUrl } from "@/lib/api/upload-media";
import { cn } from "@/lib/utils";
import { ChatMessage, formatDurationLabel } from "./chat-room-types";

const PLAYBACK_SPEEDS = [1, 1.5, 2] as const;
const DEFAULT_WAVEFORM = [0.16, 0.24, 0.38, 0.52, 0.3, 0.58, 0.24, 0.68, 0.42, 0.2, 0.6, 0.32, 0.72, 0.44, 0.28, 0.5, 0.36, 0.64, 0.4, 0.22, 0.58, 0.3, 0.7, 0.48];

function readWaveformSamples(message: ChatMessage) {
  const rawWaveform = Array.isArray(message.metadata.waveform) ? message.metadata.waveform : [];
  const normalized = rawWaveform
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
    .map((value) => Math.max(0.08, Math.min(1, value)));

  return normalized.length > 0 ? normalized : DEFAULT_WAVEFORM;
}

function formatClock(seconds: number) {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function VoiceMessageBubble({
  message,
  isOwn,
  nextAutoPlayMessageId,
  onMarkPlayed,
}: {
  message: ChatMessage;
  isOwn: boolean;
  nextAutoPlayMessageId: string | null;
  onMarkPlayed: (messageId: string, playbackRate: number) => Promise<void> | void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobPlaybackUrlRef = useRef<string | null>(null);
  const waveformRef = useRef<HTMLButtonElement | null>(null);
  const playbackErrorReportedRef = useRef(false);
  const [duration, setDuration] = useState<number>(() => {
    const metadataDuration = Number(message.metadata.durationSeconds);
    return Number.isFinite(metadataDuration) && metadataDuration > 0 ? metadataDuration : 0;
  });
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [speedIndex, setSpeedIndex] = useState(0);
  const markPlayedRef = useRef(false);
  const waveform = useMemo(() => readWaveformSamples(message), [message]);
  const playbackRate = PLAYBACK_SPEEDS[speedIndex] ?? 1;
  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const hasPlayed = isOwn || message.playedByViewer;
  const mimeType = typeof message.metadata.mimeType === "string" ? message.metadata.mimeType : null;
  const resolvedMediaUrl = useMemo(
    () => (typeof message.mediaUrl === "string" && message.mediaUrl ? normalizeMediaUrl(message.mediaUrl) : null),
    [message.mediaUrl],
  );
  const reportPlaybackFailure = useCallback(
    (reason: string, mediaError?: MediaError | null) => {
      if (playbackErrorReportedRef.current) {
        return;
      }

      playbackErrorReportedRef.current = true;
      Sentry.captureMessage("Voice message playback failed", {
        level: "warning",
        tags: {
          feature: "voice-message",
          reason,
          own_message: String(isOwn),
        },
        extra: {
          messageId: message.id,
          mimeType,
          mediaErrorCode: mediaError?.code ?? null,
          mediaErrorMessage: mediaError?.message ?? null,
        },
      });
    },
    [isOwn, message.id, mimeType],
  );

  const attemptPlayback = useCallback(
    async (audio: HTMLAudioElement) => {
      audio.playbackRate = playbackRate;
      return audio.play().then(() => true).catch(() => false);
    },
    [playbackRate],
  );

  const reloadAudioSource = useCallback(async (audio: HTMLAudioElement) => {
    await new Promise<void>((resolve) => {
      const cleanup = () => {
        window.clearTimeout(timeoutId);
        audio.removeEventListener("loadedmetadata", handleReady);
        audio.removeEventListener("canplay", handleReady);
        audio.removeEventListener("error", handleReady);
        resolve();
      };
      const handleReady = () => {
        cleanup();
      };
      const timeoutId = window.setTimeout(cleanup, 1200);

      audio.addEventListener("loadedmetadata", handleReady, { once: true });
      audio.addEventListener("canplay", handleReady, { once: true });
      audio.addEventListener("error", handleReady, { once: true });
      audio.load();
    });
  }, []);

  const ensureBlobPlaybackSource = useCallback(async (audio: HTMLAudioElement) => {
    if (!resolvedMediaUrl) {
      return false;
    }

    if (blobPlaybackUrlRef.current) {
      if (audio.src !== blobPlaybackUrlRef.current) {
        audio.src = blobPlaybackUrlRef.current;
      }
      await reloadAudioSource(audio);
      return true;
    }

    const response = await fetch(resolvedMediaUrl, {
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) {
      return false;
    }

    const fetchedBlob = await response.blob();
    const normalizedBlob =
      mimeType && (!fetchedBlob.type || fetchedBlob.type === "application/octet-stream")
        ? new Blob([fetchedBlob], { type: mimeType })
        : fetchedBlob;
    const objectUrl = URL.createObjectURL(normalizedBlob);
    blobPlaybackUrlRef.current = objectUrl;
    audio.src = objectUrl;
    await reloadAudioSource(audio);
    return true;
  }, [mimeType, reloadAudioSource, resolvedMediaUrl]);

  const pausePlayback = useCallback(() => {
    if (!audioRef.current) {
      return;
    }

    audioRef.current.pause();
    setIsPlaying(false);
  }, []);

  const markPlayed = useCallback(() => {
    if (isOwn || markPlayedRef.current) {
      return;
    }

    markPlayedRef.current = true;
    void onMarkPlayed(message.id, playbackRate);
  }, [isOwn, message.id, onMarkPlayed, playbackRate]);

  const playAudio = useCallback(async () => {
    if (!audioRef.current) {
      return;
    }

    setPlaybackError(null);
    setIsLoading(true);
    if (
      audioRef.current.error ||
      (audioRef.current.readyState === 0 &&
        audioRef.current.networkState === HTMLMediaElement.NETWORK_NO_SOURCE)
    ) {
      await reloadAudioSource(audioRef.current);
    }
    window.dispatchEvent(new CustomEvent("nb:voice-note-play", { detail: { messageId: message.id } }));
    let didPlay = await attemptPlayback(audioRef.current);
    if (!didPlay && audioRef.current.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await reloadAudioSource(audioRef.current);
      didPlay = await attemptPlayback(audioRef.current);
    }
    if (!didPlay) {
      const hasBlobFallback = await ensureBlobPlaybackSource(audioRef.current);
      if (hasBlobFallback) {
        didPlay = await attemptPlayback(audioRef.current);
      }
    }
    setIsLoading(false);
    if (!didPlay) {
      setIsPlaying(false);
      reportPlaybackFailure("play_rejected", audioRef.current.error);
      setPlaybackError("Couldn't play this voice message. Tap play to try again.");
      return;
    }

    setIsPlaying(!audioRef.current.paused);
    markPlayed();
  }, [attemptPlayback, ensureBlobPlaybackSource, markPlayed, message.id, reloadAudioSource, reportPlaybackFailure]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    const handleLoadedMetadata = () => {
      setDuration(audio.duration || duration || 0);
      setPlaybackError(null);
      setIsLoading(false);
    };
    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setIsLoading(false);
      setCurrentTime(audio.duration || duration || 0);
      if (!isOwn && nextAutoPlayMessageId) {
        window.dispatchEvent(
          new CustomEvent("nb:voice-note-autoplay", {
            detail: { messageId: nextAutoPlayMessageId },
          }),
        );
      }
    };
    const handlePause = () => {
      setIsPlaying(false);
      setIsLoading(false);
    };
    const handlePlay = () => {
      setIsPlaying(true);
      setIsLoading(false);
      markPlayed();
    };
    const handleWaiting = () => {
      setIsLoading(true);
    };
    const handleError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      reportPlaybackFailure("media_element_error", audio.error);
      setPlaybackError("This voice message isn't available right now. Tap play to try again.");
    };

    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("waiting", handleWaiting);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("error", handleError);
    };
  }, [duration, isOwn, markPlayed, nextAutoPlayMessageId, reportPlaybackFailure]);

  useEffect(() => {
    if (!audioRef.current) {
      return;
    }

    audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    function handleForeignPlayback(event: Event) {
      const customEvent = event as CustomEvent<{ messageId?: string }>;
      if (customEvent.detail?.messageId === message.id) {
        return;
      }

      pausePlayback();
    }

    function handleAutoPlay(event: Event) {
      const customEvent = event as CustomEvent<{ messageId?: string }>;
      if (customEvent.detail?.messageId !== message.id) {
        return;
      }

      void playAudio();
    }

    window.addEventListener("nb:voice-note-play", handleForeignPlayback as EventListener);
    window.addEventListener("nb:voice-note-autoplay", handleAutoPlay as EventListener);

    return () => {
      window.removeEventListener("nb:voice-note-play", handleForeignPlayback as EventListener);
      window.removeEventListener("nb:voice-note-autoplay", handleAutoPlay as EventListener);
    };
  }, [message.id, pausePlayback, playAudio]);

  useEffect(() => {
    markPlayedRef.current = message.playedByViewer;
    playbackErrorReportedRef.current = false;
  }, [message.id, message.playedByViewer]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    if (blobPlaybackUrlRef.current) {
      URL.revokeObjectURL(blobPlaybackUrlRef.current);
      blobPlaybackUrlRef.current = null;
    }

    audio.src = resolvedMediaUrl ?? "";
    audio.pause();
    audio.currentTime = 0;
    audio.load();
  }, [message.id, resolvedMediaUrl]);

  useEffect(() => {
    return () => {
      if (blobPlaybackUrlRef.current) {
        URL.revokeObjectURL(blobPlaybackUrlRef.current);
        blobPlaybackUrlRef.current = null;
      }
      pausePlayback();
    };
  }, [pausePlayback]);

  function handleTogglePlayback() {
    if (isPlaying) {
      pausePlayback();
      return;
    }

    void playAudio();
  }

  function handleWaveformSeek(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!audioRef.current || !waveformRef.current || duration <= 0) {
      return;
    }

    const bounds = waveformRef.current.getBoundingClientRect();
    const percentage = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    audioRef.current.currentTime = duration * percentage;
    setCurrentTime(audioRef.current.currentTime);
    if (!isPlaying) {
      void playAudio();
    }
  }

  function toggleSpeed() {
    setSpeedIndex((current) => (current + 1) % PLAYBACK_SPEEDS.length);
  }

  const displayedDuration = isPlaying ? Math.max(0, duration - currentTime) : duration;

  return (
    <div className="min-w-[15rem] max-w-[22rem]">
      <audio ref={audioRef} src={resolvedMediaUrl ?? undefined} preload="metadata" playsInline />

      <div className="flex items-center gap-3">
        <button
          type="button"
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors",
            isOwn ? "bg-primary-foreground/16 text-primary-foreground" : "bg-primary/10 text-primary",
          )}
          onClick={handleTogglePlayback}
        >
          {isLoading ? (
            <span className="text-[11px] font-semibold">...</span>
          ) : isPlaying ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <button
          type="button"
          ref={waveformRef}
          className="flex min-w-0 flex-1 items-center gap-0.5"
          onPointerDown={handleWaveformSeek}
        >
          {waveform.map((value, index) => {
            const active = progress >= index / waveform.length;
            return (
              <span
                key={`${message.id}-${index}-${value}`}
                className={cn(
                  "w-1 rounded-full transition-all",
                  isOwn
                    ? active
                      ? "bg-primary-foreground"
                      : "bg-primary-foreground/35"
                    : active
                      ? "bg-primary"
                      : "bg-muted-foreground/35",
                )}
                style={{ height: `${Math.round(value * 28) + 8}px` }}
              />
            );
          })}
        </button>

        <div className="flex shrink-0 items-center gap-2">
          {!hasPlayed && (
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" aria-label="Unplayed voice message" />
          )}
          <button
            type="button"
            className={cn(
              "rounded-full px-2 py-1 text-[11px] font-semibold",
              isOwn ? "bg-primary-foreground/12 text-primary-foreground/90" : "bg-primary/10 text-primary",
            )}
            onClick={toggleSpeed}
          >
            {playbackRate}x
          </button>
        </div>
      </div>

      <div className={cn("mt-2 flex items-center justify-between text-[11px]", isOwn ? "text-primary-foreground/80" : "text-muted-foreground")}>
        <span>{formatClock(displayedDuration || Number(message.metadata.durationSeconds) || 0)}</span>
        <span className={playbackError ? "text-destructive" : undefined}>
          {playbackError ?? formatDurationLabel(Number(message.metadata.durationSeconds) || duration) ?? formatClock(duration)}
        </span>
      </div>
    </div>
  );
}
