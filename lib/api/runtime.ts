"use client";

import { Capacitor } from "@capacitor/core";

type ResolvedBackendRuntime = {
  origin: string;
  apiBaseUrl: string;
  socketUrl: string;
};

const PRODUCTION_NATIVE_BACKEND_ORIGIN =
  "https://notsipbook-api-production-ccf3a85b.up.railway.app";
const PRODUCTION_WEB_ORIGIN = "https://notsipbook.vercel.app";
// The previous Railway workspace expired and its host returns Railway's
// "Application not found". Ignore any env value that still points there so a
// stale deployment variable cannot take the app offline again.
const RETIRED_BACKEND_HOST = "notsipbook-api-production-871f.up.railway.app";

function withoutRetiredOrigin(value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.includes(RETIRED_BACKEND_HOST) ? undefined : trimmed;
}

const RAW_API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || "/api/v1";
const RAW_SOCKET_URL = withoutRetiredOrigin(process.env.NEXT_PUBLIC_SOCKET_URL);
const RAW_AUTH_MODE = process.env.NEXT_PUBLIC_AUTH_MODE;
const RAW_NATIVE_BACKEND_ORIGIN =
  withoutRetiredOrigin(process.env.NEXT_PUBLIC_NATIVE_BACKEND_ORIGIN) ||
  PRODUCTION_NATIVE_BACKEND_ORIGIN;

let resolvedRuntime: ResolvedBackendRuntime | null = null;

function canUseWindow() {
  return typeof window !== "undefined";
}

export function isNativeAppRuntime() {
  return canUseWindow() && Capacitor.isNativePlatform();
}

function normalizeOrigin(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  try {
    return new URL(value.trim().replace(/\/$/, "")).origin;
  } catch {
    return null;
  }
}

function buildRuntime(origin: string): ResolvedBackendRuntime {
  const normalizedOrigin = origin.replace(/\/$/, "");
  return {
    origin: normalizedOrigin,
    apiBaseUrl: `${normalizedOrigin}/v1`,
    socketUrl: normalizedOrigin,
  };
}

function getNativeRuntime() {
  const configuredOrigin = normalizeOrigin(RAW_NATIVE_BACKEND_ORIGIN);
  if (configuredOrigin !== PRODUCTION_NATIVE_BACKEND_ORIGIN) {
    throw new Error("The native application backend configuration is invalid.");
  }

  return buildRuntime(PRODUCTION_NATIVE_BACKEND_ORIGIN);
}

function getWebRuntime(): ResolvedBackendRuntime {
  const baseOrigin = canUseWindow() ? window.location.origin : PRODUCTION_WEB_ORIGIN;

  try {
    const apiUrl = new URL(RAW_API_BASE_URL, baseOrigin);
    return {
      origin: apiUrl.origin,
      apiBaseUrl: apiUrl.toString().replace(/\/$/, ""),
      socketUrl: normalizeOrigin(RAW_SOCKET_URL) ?? apiUrl.origin,
    };
  } catch {
    return {
      origin: baseOrigin,
      apiBaseUrl: RAW_API_BASE_URL,
      socketUrl: normalizeOrigin(RAW_SOCKET_URL) ?? baseOrigin,
    };
  }
}

function getRuntime() {
  if (resolvedRuntime) {
    return resolvedRuntime;
  }

  resolvedRuntime = isNativeAppRuntime() ? getNativeRuntime() : getWebRuntime();
  return resolvedRuntime;
}

export function getApiBaseUrl() {
  return getRuntime().apiBaseUrl;
}

export async function resolveApiBaseUrl() {
  return getRuntime().apiBaseUrl;
}

export function isEmbeddedTokenAuthEnabled() {
  return RAW_AUTH_MODE === "token" || isNativeAppRuntime();
}

export function getSocketUrl() {
  return getRuntime().socketUrl;
}

export async function resolveSocketUrl() {
  return getRuntime().socketUrl;
}

export async function resolveRuntimeConfig() {
  return getRuntime();
}

export async function warmRuntimeConfig() {
  return getRuntime();
}

export function invalidateRuntimeConfig() {
  resolvedRuntime = null;
}

export function getApiOrigin() {
  return getRuntime().origin;
}

export function resolveAppUrl(value: string) {
  if (!value) {
    return value;
  }

  try {
    return new URL(value, `${getApiOrigin()}/`).toString();
  } catch {
    return value;
  }
}
