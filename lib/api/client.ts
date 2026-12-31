"use client";

import * as Sentry from "@sentry/nextjs";
import { invalidateRuntimeConfig, isEmbeddedTokenAuthEnabled, resolveApiBaseUrl } from "@/lib/api/runtime";
import { normalizeResponsePayload } from "@/lib/api/normalize-response";
import { isSafeUserFacingMessage } from "@/lib/errors/user-facing";
type SessionRefreshOutcome = "ok" | "invalid" | "unavailable";
let refreshPromise: Promise<SessionRefreshOutcome> | null = null;
let sessionPreflightPromise: Promise<boolean> | null = null;
let lastSessionPreflightAt = 0;
const SESSION_PREFLIGHT_WINDOW_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const UPLOAD_REQUEST_TIMEOUT_MS = 10 * 60_000;
const AUTH_REQUEST_TIMEOUT_MS = 6_000;
const ACCESS_TOKEN_STORAGE_KEY = "nb:auth:access-token:v1";
const REFRESH_TOKEN_STORAGE_KEY = "nb:auth:refresh-token:v1";
const OFFLINE_MESSAGE = "Connection unavailable right now. Saved content on this device is still available.";
type JsonBody =
  | Record<string, unknown>
  | Array<Record<string, unknown>>
  | string
  | number
  | boolean
  | null;

type ApiFetchInit = Omit<RequestInit, "body"> & {
  body?: BodyInit | JsonBody;
};

type ApiFetchOptions = {
  retryOnUnauthorized?: boolean;
  retryOnNetworkError?: boolean;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

class RequestTimeoutError extends Error {
  constructor(public readonly timeoutMs: number) {
    super(`The server took longer than ${Math.round(timeoutMs / 1000)} seconds to respond.`);
    this.name = "RequestTimeoutError";
  }
}

function isAbortError(error: unknown) {
  return (
    error instanceof DOMException && error.name === "AbortError"
  ) || (
    error instanceof Error && error.name === "AbortError"
  );
}

function isUploadLikeRequest(path: string, init: ApiFetchInit) {
  return (
    init.body instanceof FormData ||
    path.startsWith("/media/upload") ||
    path.startsWith("/media/complete")
  );
}

export function isNetworkConnectionError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 0;
  }

  if (!(error instanceof Error)) {
    return false;
  }

  const normalizedMessage = error.message.toLowerCase();
  if (
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("networkerror") ||
    normalizedMessage.includes("network request failed") ||
    normalizedMessage.includes("no live connection") ||
    normalizedMessage.includes("connection unavailable")
  ) {
    return true;
  }

  return "cause" in error && error.cause ? isNetworkConnectionError(error.cause) : false;
}

function buildFriendlyNetworkMessage(error: unknown, context: { upload: boolean; auth?: boolean }) {
  if (error instanceof RequestTimeoutError) {
    return context.upload
      ? "This upload is taking longer than expected. Keep NotsipBook open and try again on a stronger LAN connection if it does not finish."
      : "The server is taking longer than expected to respond. Please try again in a moment.";
  }

  if (isAbortError(error)) {
    return context.upload
      ? "The upload was interrupted before it finished. Please retry the upload."
      : "The request was interrupted before it finished. Please try again.";
  }

  const rawMessage = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalizedMessage = rawMessage.toLowerCase();

  if (
    context.auth &&
    (
      normalizedMessage.includes("failed to fetch") ||
      normalizedMessage.includes("networkerror") ||
      normalizedMessage.includes("load failed") ||
      normalizedMessage.includes("network request failed")
    )
  ) {
    return "Connection unavailable right now. Check your internet connection and try again. If you opened a saved app icon or old page, open the site link directly.";
  }

  if (
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("networkerror") ||
    normalizedMessage.includes("load failed") ||
    normalizedMessage.includes("network request failed")
  ) {
    return OFFLINE_MESSAGE;
  }

  return OFFLINE_MESSAGE;
}

function getStatusFallbackMessage(status: number) {
  if (status === 400 || status === 422) {
    return "That request could not be completed. Check the information and try again.";
  }

  if (status === 401) {
    return "Your session has expired. Sign in again.";
  }

  if (status === 403) {
    return "You don't have permission to do that.";
  }

  if (status === 404) {
    return "That item is no longer available.";
  }

  if (status === 409) {
    return "This information changed elsewhere. Refresh and try again.";
  }

  if (status === 413) {
    return "This file is too large to upload.";
  }

  if (status === 429) {
    return "Too many requests are happening at once. Please wait a moment and try again.";
  }

  return "Something went wrong. Please try again.";
}

function normalizeUserFacingApiMessage(message: unknown, status: number) {
  if (typeof message !== "string") {
    return getStatusFallbackMessage(status);
  }

  const normalized = message.trim();
  if (!isSafeUserFacingMessage(normalized)) {
    return getStatusFallbackMessage(status);
  }

  return normalized;
}

function reportApiFailure(error: unknown, input: { path: string; method: string; status: number }) {
  Sentry.captureException(error instanceof Error ? error : new Error("API request failed"), {
    tags: {
      feature: "api-client",
      request_method: input.method,
      response_status: String(input.status),
    },
    extra: {
      path: input.path,
    },
  });
}

function shouldAttemptRefresh(path: string) {
  return (
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/refresh") &&
    !path.startsWith("/auth/session")
  );
}

function isTokenAuthRequest(path: string) {
  return (
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/register") ||
    path.startsWith("/auth/refresh")
  );
}

function readStoredToken(key: string) {
  if (typeof window === "undefined" || !isEmbeddedTokenAuthEnabled()) {
    return null;
  }

  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredToken(key: string, value: string | null) {
  if (typeof window === "undefined" || !isEmbeddedTokenAuthEnabled()) {
    return;
  }

  try {
    if (value) {
      window.localStorage.setItem(key, value);
      return;
    }

    window.localStorage.removeItem(key);
  } catch {
    // Ignore local persistence failures.
  }
}

export function getStoredAccessToken() {
  return readStoredToken(ACCESS_TOKEN_STORAGE_KEY);
}

export function getStoredRefreshToken() {
  return readStoredToken(REFRESH_TOKEN_STORAGE_KEY);
}

function storeAuthTokens(payload: unknown) {
  if (!isEmbeddedTokenAuthEnabled() || !payload || typeof payload !== "object") {
    return;
  }

  const accessToken = "accessToken" in payload && typeof payload.accessToken === "string" ? payload.accessToken : null;
  const refreshToken = "refreshToken" in payload && typeof payload.refreshToken === "string" ? payload.refreshToken : null;

  if (accessToken) {
    writeStoredToken(ACCESS_TOKEN_STORAGE_KEY, accessToken);
  }

  if (refreshToken) {
    writeStoredToken(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
  }
}

export function clearStoredAuthTokens() {
  writeStoredToken(ACCESS_TOKEN_STORAGE_KEY, null);
  writeStoredToken(REFRESH_TOKEN_STORAGE_KEY, null);
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutHandle = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const upstreamSignal = init.signal;

  if (upstreamSignal) {
    if (upstreamSignal.aborted) {
      controller.abort();
    } else {
      upstreamSignal.addEventListener("abort", () => controller.abort(), { once: true });
    }
  }

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut && isAbortError(error)) {
      throw new RequestTimeoutError(timeoutMs);
    }

    throw error;
  } finally {
    window.clearTimeout(timeoutHandle);
  }
}

async function performRequest(path: string, init: ApiFetchInit = {}) {
  const apiBaseUrl = await resolveApiBaseUrl();
  let requestBody = init.body;
  if (
    isEmbeddedTokenAuthEnabled() &&
    isTokenAuthRequest(path) &&
    requestBody &&
    typeof requestBody === "object" &&
    !(requestBody instanceof FormData) &&
    !Array.isArray(requestBody)
  ) {
    requestBody = {
      tokenTransport: "json",
      ...(requestBody as Record<string, unknown>),
    };
  }

  const headers = new Headers(init.headers);
  const isJsonBody = requestBody && !(requestBody instanceof FormData) && !headers.has("Content-Type");

  if (isJsonBody) {
    headers.set("Content-Type", "application/json");
  }

  if (isEmbeddedTokenAuthEnabled()) {
    const accessToken = getStoredAccessToken();
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }
  }

  const body: BodyInit | undefined =
    requestBody && isJsonBody && typeof requestBody !== "string"
      ? JSON.stringify(requestBody)
      : (requestBody as BodyInit | undefined);

  return fetchWithTimeout(`${apiBaseUrl}${path}`, {
    ...init,
    cache: init.cache ?? "no-store",
    headers,
    credentials: isEmbeddedTokenAuthEnabled() ? "omit" : "include",
    body,
  }, isUploadLikeRequest(path, init) ? UPLOAD_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
}

async function ensureSessionReady(path: string) {
  if (!shouldAttemptRefresh(path) || path.startsWith("/auth/session")) {
    return true;
  }

  if (Date.now() - lastSessionPreflightAt < SESSION_PREFLIGHT_WINDOW_MS) {
    return true;
  }

  if (!sessionPreflightPromise) {
    const apiBaseUrl = await resolveApiBaseUrl();
    const headers = new Headers();
    if (isEmbeddedTokenAuthEnabled()) {
      const accessToken = getStoredAccessToken();
      if (accessToken) {
        headers.set("Authorization", `Bearer ${accessToken}`);
      }
    }

    sessionPreflightPromise = fetchWithTimeout(`${apiBaseUrl}/auth/session`, {
      method: "GET",
      cache: "no-store",
      credentials: isEmbeddedTokenAuthEnabled() ? "omit" : "include",
      headers,
    }, AUTH_REQUEST_TIMEOUT_MS)
      .then((response) => {
        if (response.ok) {
          lastSessionPreflightAt = Date.now();
          return true;
        }

        return false;
      })
      .catch(() => false)
      .finally(() => {
        sessionPreflightPromise = null;
      });
  }

  return sessionPreflightPromise;
}

async function refreshSession(): Promise<SessionRefreshOutcome> {
  if (!refreshPromise) {
    const apiBaseUrl = await resolveApiBaseUrl();
    const refreshToken = isEmbeddedTokenAuthEnabled() ? getStoredRefreshToken() : null;

    if (isEmbeddedTokenAuthEnabled() && !refreshToken) {
      clearStoredAuthTokens();
      return "invalid";
    }

    const headers = new Headers();
    if (isEmbeddedTokenAuthEnabled()) {
      const accessToken = getStoredAccessToken();
      if (accessToken) {
        headers.set("Authorization", `Bearer ${accessToken}`);
      }
      headers.set("Content-Type", "application/json");
    }

    refreshPromise = fetchWithTimeout(`${apiBaseUrl}/auth/refresh`, {
      method: "POST",
      credentials: isEmbeddedTokenAuthEnabled() ? "omit" : "include",
      headers,
      body: isEmbeddedTokenAuthEnabled()
        ? JSON.stringify({
            refreshToken,
            tokenTransport: "json",
          })
        : undefined,
    }, AUTH_REQUEST_TIMEOUT_MS)
      .then(async (response): Promise<SessionRefreshOutcome> => {
        if (response.ok) {
          lastSessionPreflightAt = Date.now();
          const payload = await response.json().catch(() => null);
          storeAuthTokens(payload);
          return "ok";
        }

        if (response.status === 401 || response.status === 403) {
          if (isEmbeddedTokenAuthEnabled()) {
            clearStoredAuthTokens();
          }
          return "invalid";
        }

        // Server or gateway trouble is not proof that the stored session was
        // revoked. Keep the tokens and let the caller fall back to cached data.
        return "unavailable";
      })
      .catch((): SessionRefreshOutcome => "unavailable")
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

export async function refreshApiSession() {
  return refreshSession();
}

export async function apiFetch<T>(path: string, init: ApiFetchInit = {}, options: ApiFetchOptions = {}): Promise<T> {
  if (options.retryOnUnauthorized !== false) {
    await ensureSessionReady(path);
  }

  let response: Response;
  try {
    response = await performRequest(path, init);
  } catch (error) {
    const requestMethod = (init.method ?? "GET").toUpperCase();
    const networkContext = {
      upload: isUploadLikeRequest(path, init),
      auth: path === "/auth/login" || path === "/auth/register",
    };
    const canRetryNetworkError =
      options.retryOnNetworkError !== false &&
      (
        requestMethod === "GET" ||
        requestMethod === "HEAD" ||
        requestMethod === "OPTIONS" ||
        (requestMethod === "POST" && (path === "/auth/login" || path === "/auth/refresh"))
      );

    if (canRetryNetworkError) {
      invalidateRuntimeConfig();

      try {
        response = await performRequest(path, init);
      } catch (retryError) {
        if (retryError instanceof ApiError) {
          throw retryError;
        }

        reportApiFailure(retryError, {
          path,
          method: requestMethod,
          status: 0,
        });
        throw new ApiError(
          buildFriendlyNetworkMessage(retryError, networkContext),
          0,
        );
      }
    } else {
      if (error instanceof ApiError) {
        throw error;
      }

      reportApiFailure(error, {
        path,
        method: requestMethod,
        status: 0,
      });
      throw new ApiError(
        buildFriendlyNetworkMessage(error, networkContext),
        0,
      );
    }
  }

  if (response.ok) {
    lastSessionPreflightAt = Date.now();
  }

  if (
    response.status === 401 &&
    options.retryOnUnauthorized !== false &&
    shouldAttemptRefresh(path)
  ) {
    const refreshOutcome = await refreshSession();
    if (refreshOutcome === "ok") {
      return apiFetch<T>(path, init, {
        ...options,
        retryOnUnauthorized: false,
      });
    }

    if (refreshOutcome === "unavailable") {
      reportApiFailure(new Error("Session refresh temporarily unavailable"), {
        path,
        method: (init.method ?? "GET").toUpperCase(),
        status: 0,
      });
      throw new ApiError(OFFLINE_MESSAGE, 0);
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const technicalMessage = payload?.message ?? `Request failed with status ${response.status}.`;
    if (
      response.status >= 500 ||
      typeof technicalMessage !== "string" ||
      !isSafeUserFacingMessage(technicalMessage)
    ) {
      reportApiFailure(new Error(typeof technicalMessage === "string" ? technicalMessage : "API request failed"), {
        path,
        method: (init.method ?? "GET").toUpperCase(),
        status: response.status,
      });
    }
    const message = normalizeUserFacingApiMessage(technicalMessage, response.status);

    throw new ApiError(message, response.status, payload?.details);
  }

  storeAuthTokens(payload);
  return normalizeResponsePayload(payload) as T;
}
