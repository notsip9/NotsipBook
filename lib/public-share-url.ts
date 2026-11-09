import { isNativeAppRuntime } from "./api/runtime";

const PRODUCTION_WEB_ORIGIN = "https://notsipbook.vercel.app";

export function buildPublicShareUrl(origin: string, kind: "p" | "r", id: string) {
  return `${origin.replace(/\/+$/, "")}/${kind}/${id}`;
}

export function getPublicShareOrigin() {
  if (typeof window === "undefined" || isNativeAppRuntime()) {
    return PRODUCTION_WEB_ORIGIN;
  }

  return window.location.origin;
}

export function buildPublicPostUrl(postId: string) {
  return buildPublicShareUrl(getPublicShareOrigin(), "p", postId);
}

export function buildPublicReelUrl(reelId: string) {
  return buildPublicShareUrl(getPublicShareOrigin(), "r", reelId);
}
