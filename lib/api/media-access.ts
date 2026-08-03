"use client";

import { getApiOrigin, resolveAppUrl } from "@/lib/api/runtime";

const MEDIA_ACCESS_STORAGE_KEY = "nb:media-access-token:v1";
const MEDIA_ACCESS_EXPIRY_SKEW_MS = 5 * 60_000;
const LOCAL_MEDIA_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "notsip",
  "notsip.local",
  "app.notsip.book",
  "auth.notsip.book",
  "api.notsip.book",
]);

type StoredMediaAccess = {
  token: string;
  expiresAt: string | null;
};

let mediaAccessToken: string | null = null;
let mediaAccessTokenExpiresAt: string | null = null;
let mediaAccessVersion = 0;
const mediaAccessListeners = new Set<() => void>();

function canUseWindow() {
  return typeof window !== "undefined";
}

function readStoredMediaAccess() {
  if (!canUseWindow()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(MEDIA_ACCESS_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as StoredMediaAccess;
    if (!parsed?.token || typeof parsed.token !== "string") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function writeStoredMediaAccess(value: StoredMediaAccess | null) {
  if (!canUseWindow()) {
    return;
  }

  try {
    if (!value) {
      window.localStorage.removeItem(MEDIA_ACCESS_STORAGE_KEY);
      return;
    }

    window.localStorage.setItem(MEDIA_ACCESS_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Ignore persistence failures and keep the in-memory token.
  }
}

function isUsableMediaAccess(value: StoredMediaAccess | null) {
  if (!value?.token) {
    return false;
  }

  if (!value.expiresAt) {
    return true;
  }

  const expiresAtMs = new Date(value.expiresAt).getTime();
  return Number.isFinite(expiresAtMs) && expiresAtMs - Date.now() > MEDIA_ACCESS_EXPIRY_SKEW_MS;
}

function getCurrentMediaAccessToken() {
  if (isUsableMediaAccess({ token: mediaAccessToken ?? "", expiresAt: mediaAccessTokenExpiresAt })) {
    return mediaAccessToken;
  }

  const stored = readStoredMediaAccess();
  if (!stored || !isUsableMediaAccess(stored)) {
    mediaAccessToken = null;
    mediaAccessTokenExpiresAt = null;
    writeStoredMediaAccess(null);
    return null;
  }

  mediaAccessToken = stored.token;
  mediaAccessTokenExpiresAt = stored.expiresAt;
  return mediaAccessToken;
}

function shouldAttachMediaToken(url: URL) {
  return url.pathname.startsWith("/storage/") || url.pathname.startsWith("/api/v1/media/");
}

export function setMediaAccessToken(token: string | null, expiresAt: string | null = null) {
  const changed = mediaAccessToken !== token || mediaAccessTokenExpiresAt !== expiresAt;
  mediaAccessToken = token;
  mediaAccessTokenExpiresAt = expiresAt;

  if (!token) {
    writeStoredMediaAccess(null);
  } else {
    writeStoredMediaAccess({
      token,
      expiresAt,
    });
  }

  if (changed) {
    mediaAccessVersion += 1;
    mediaAccessListeners.forEach((listener) => listener());
  }
}

export function clearMediaAccessToken() {
  setMediaAccessToken(null, null);
}

export function appendMediaAccessToken(url: string) {
  const token = getCurrentMediaAccessToken();
  if (!url) {
    return url;
  }

  try {
    const resolved = new URL(url, canUseWindow() ? window.location.origin : "http://localhost");
    if (!shouldAttachMediaToken(resolved)) {
      return resolved.toString();
    }

    resolved.searchParams.delete("nb_media_token");
    if (token) {
      resolved.searchParams.set("nb_media_token", token);
    }
    return resolved.toString();
  } catch {
    return url;
  }
}

export function resolveMediaAccessUrl(publicUrl: string) {
  if (!publicUrl || typeof window === "undefined") {
    return publicUrl;
  }

  try {
    const mediaOrigin = getApiOrigin();
    const resolvedUrl = new URL(publicUrl, `${mediaOrigin}/`);
    if (!/^https?:$/i.test(resolvedUrl.protocol)) {
      return publicUrl;
    }

    const isPortableLocalMedia =
      resolvedUrl.pathname.startsWith("/storage/") &&
      LOCAL_MEDIA_HOSTS.has(resolvedUrl.hostname.toLowerCase());

    if (resolvedUrl.origin === mediaOrigin || isPortableLocalMedia) {
      return appendMediaAccessToken(
        resolveAppUrl(`${resolvedUrl.pathname}${resolvedUrl.search}${resolvedUrl.hash}`),
      );
    }

    return appendMediaAccessToken(resolvedUrl.toString());
  } catch {
    return publicUrl;
  }
}

export function subscribeToMediaAccess(listener: () => void) {
  mediaAccessListeners.add(listener);
  return () => {
    mediaAccessListeners.delete(listener);
  };
}

export function getMediaAccessVersionSnapshot() {
  return mediaAccessVersion;
}

export function getMediaAccessTokenSnapshot() {
  return {
    token: getCurrentMediaAccessToken(),
    expiresAt: mediaAccessTokenExpiresAt,
  };
}
