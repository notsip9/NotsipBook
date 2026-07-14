import type { FastifyRequest } from "fastify";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "./cookies";
import { forbidden } from "./errors";
import { isAllowedOrigin } from "./origins";

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function firstHeaderValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function originFromReferer(referer: string | undefined) {
  if (!referer) {
    return null;
  }

  try {
    const parsed = new URL(referer);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function assertSafeCookieAuthRequest(
  request: Pick<FastifyRequest, "method" | "headers" | "cookies">,
) {
  if (!unsafeMethods.has(request.method.toUpperCase())) {
    return;
  }

  const authorization = firstHeaderValue(request.headers.authorization);
  if (authorization?.startsWith("Bearer ")) {
    return;
  }

  const hasAuthCookie = Boolean(request.cookies?.[ACCESS_COOKIE] || request.cookies?.[REFRESH_COOKIE]);
  if (!hasAuthCookie) {
    return;
  }

  const origin = firstHeaderValue(request.headers.origin);
  if (origin) {
    if (isAllowedOrigin(origin)) {
      return;
    }

    throw forbidden("Cross-site request validation failed.");
  }

  const refererOrigin = originFromReferer(firstHeaderValue(request.headers.referer));
  if (refererOrigin && isAllowedOrigin(refererOrigin)) {
    return;
  }

  throw forbidden("Cross-site request validation failed.");
}
