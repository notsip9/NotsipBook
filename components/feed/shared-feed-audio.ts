"use client";

import { useCallback, useSyncExternalStore } from "react";

let sharedMuted = true;
let activeFeedPlaybackId: string | null = null;
let activeFeedPlaybackElement: HTMLMediaElement | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  listeners.forEach((listener) => listener());
}

export function setSharedFeedMuted(nextMuted: boolean) {
  sharedMuted = nextMuted;
  emit();
}

export function claimSharedFeedPlayback(id: string, mediaElement: HTMLMediaElement) {
  if (activeFeedPlaybackElement && activeFeedPlaybackElement !== mediaElement) {
    activeFeedPlaybackElement.pause();
  }

  activeFeedPlaybackId = id;
  activeFeedPlaybackElement = mediaElement;
  emit();
}

export function releaseSharedFeedPlayback(id: string, mediaElement?: HTMLMediaElement | null) {
  const ownsActivePlayback =
    activeFeedPlaybackId === id || (mediaElement != null && activeFeedPlaybackElement === mediaElement);

  if (!ownsActivePlayback) {
    return;
  }

  activeFeedPlaybackId = null;
  activeFeedPlaybackElement = null;
  emit();
}

export function useSharedFeedAudio() {
  const muted = useSyncExternalStore(subscribe, () => sharedMuted, () => sharedMuted);
  const toggleMuted = useCallback(() => {
    setSharedFeedMuted(!sharedMuted);
  }, []);

  return {
    muted,
    setMuted: setSharedFeedMuted,
    toggleMuted,
  };
}
