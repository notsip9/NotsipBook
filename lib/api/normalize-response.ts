"use client";

import { appendMediaAccessToken } from "@/lib/api/media-access";
import { resolveAppUrl } from "@/lib/api/runtime";

function normalizeResponseUrls(value: unknown, keyHint?: string): unknown {
  if (typeof value === "string") {
    if ((keyHint && /(?:^|_)(?:url)$/i.test(keyHint)) || /Url$/.test(keyHint ?? "")) {
      return appendMediaAccessToken(resolveAppUrl(value));
    }

    return value;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => normalizeResponseUrls(entry));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, normalizeResponseUrls(entry, key)]),
    );
  }

  return value;
}

export function normalizeResponsePayload<T>(value: T): T {
  return normalizeResponseUrls(value) as T;
}
