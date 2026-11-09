"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "nb:feed:auto-scroll:v1";
const listeners = new Set<() => void>();
let cachedPreference: boolean | null = null;

function readPreference() {
  if (typeof window === "undefined") {
    return true;
  }

  if (cachedPreference !== null) {
    return cachedPreference;
  }

  try {
    cachedPreference = window.localStorage.getItem(STORAGE_KEY) !== "0";
  } catch {
    cachedPreference = true;
  }

  return cachedPreference;
}

function emitPreferenceChange() {
  listeners.forEach((listener) => listener());
}

function storePreference(next: boolean) {
  cachedPreference = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  } catch {
    // Preference still applies for this session.
  }
  emitPreferenceChange();
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  function handleStorage(event: StorageEvent) {
    if (event.key !== STORAGE_KEY) {
      return;
    }

    cachedPreference = event.newValue !== "0";
    emitPreferenceChange();
  }

  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useAutoScrollPreference() {
  const enabled = useSyncExternalStore(subscribe, readPreference, () => true);

  const setAutoScroll = useCallback((next: boolean) => {
    storePreference(next);
  }, []);

  const toggleAutoScroll = useCallback(() => {
    storePreference(!readPreference());
  }, []);

  return { enabled, setAutoScroll, toggleAutoScroll };
}
