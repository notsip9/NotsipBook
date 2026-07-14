"use client";

type NetworkInformationLike = {
  effectiveType?: string;
  saveData?: boolean;
};

function getConnection() {
  if (typeof navigator === "undefined") {
    return null;
  }

  return (navigator as Navigator & { connection?: NetworkInformationLike }).connection ?? null;
}

export function canRunBackgroundRefresh() {
  if (typeof document !== "undefined" && document.hidden) {
    return false;
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }

  if (getConnection()?.saveData) {
    return false;
  }

  return true;
}

export function getAdaptiveBackgroundRefreshInterval(baseMs: number) {
  const connection = getConnection();
  const effectiveType = connection?.effectiveType?.toLowerCase() ?? "";

  if (connection?.saveData) {
    return baseMs * 4;
  }

  if (effectiveType.includes("2g")) {
    return baseMs * 3;
  }

  if (effectiveType.includes("3g")) {
    return Math.round(baseMs * 1.5);
  }

  return baseMs;
}

export function subscribeToBackgroundRefreshResume(refresh: () => void | Promise<void>) {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handleResume = () => {
    if (!canRunBackgroundRefresh()) {
      return;
    }

    void refresh();
  };

  window.addEventListener("online", handleResume);
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleResume);
  }

  return () => {
    window.removeEventListener("online", handleResume);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleResume);
    }
  };
}
