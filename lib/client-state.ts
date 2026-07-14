"use client";

export const CLIENT_STATE_RESET_EVENT = "notsipbook:client-state-reset";

const CLIENT_UI_STORAGE_KEYS = new Set([
  "nb:app-shell:v1",
  "nb:calls:last-seen-at",
  "nb:feed-like-actions:v1",
  "nb:feed:post-studio-draft",
  "nb:feed:reel-studio-draft",
  "nb:friend-actions:v1",
  "nb:updates:muted",
  "nb:updates:viewer-audio-muted",
]);

const CLIENT_UI_STORAGE_PREFIXES = [
  "nb:api-resource:",
  "nb:chat-actions:",
  "nb:chat-snapshot:",
  "nb:chat-outbox:",
];

function canUseWindow() {
  return typeof window !== "undefined";
}

function removeMatchingLocalStorageKeys(predicate: (key: string) => boolean) {
  if (!canUseWindow()) {
    return;
  }

  try {
    const keysToRemove: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key && predicate(key)) {
        keysToRemove.push(key);
      }
    }

    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Local storage can be unavailable in private/restricted contexts.
  }
}

export function dispatchClientStateReset() {
  if (!canUseWindow()) {
    return;
  }

  window.dispatchEvent(new Event(CLIENT_STATE_RESET_EVENT));
}

export function clearClientUiStorage() {
  removeMatchingLocalStorageKeys(
    (key) => CLIENT_UI_STORAGE_KEYS.has(key) || CLIENT_UI_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix)),
  );
}
