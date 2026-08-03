"use client";

import { useSyncExternalStore } from "react";
import {
  getMediaAccessVersionSnapshot,
  resolveMediaAccessUrl,
  subscribeToMediaAccess,
} from "@/lib/api/media-access";

export function useMediaAccessUrl(url: string | null | undefined) {
  useSyncExternalStore(
    subscribeToMediaAccess,
    getMediaAccessVersionSnapshot,
    getMediaAccessVersionSnapshot,
  );

  return url ? resolveMediaAccessUrl(url) : url;
}
