"use client";

const MEDIA_ACCESS_STORAGE_KEY = "nb:media-access-token:v1";
const MEDIA_ACCESS_EXPIRY_SKEW_MS = 5 * 60_000;

type StoredMediaAccess = {
  token: string;
  expiresAt: string | null;
};

let mediaAccessToken: string | null = null;
let mediaAccessTokenExpiresAt: string | null = null;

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
  mediaAccessToken = token;
  mediaAccessTokenExpiresAt = expiresAt;

  if (!token) {
    writeStoredMediaAccess(null);
    return;
  }

  writeStoredMediaAccess({
    token,
    expiresAt,
  });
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

export function getMediaAccessTokenSnapshot() {
  return {
    token: getCurrentMediaAccessToken(),
    expiresAt: mediaAccessTokenExpiresAt,
  };
}
