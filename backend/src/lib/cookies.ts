import type { FastifyReply, FastifyRequest } from "fastify";
import { env } from "./env";
import { getAccessTokenMaxAgeMs, getRefreshTokenMaxAgeMs } from "./security";

export const ACCESS_COOKIE = "nb_access_token";
export const REFRESH_COOKIE = "nb_refresh_token";

const cookieOptions = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.COOKIE_SECURE,
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};

export function setAuthCookies(reply: FastifyReply, accessToken: string, refreshToken: string) {
  reply.setCookie(ACCESS_COOKIE, accessToken, {
    ...cookieOptions,
    maxAge: Math.floor(getAccessTokenMaxAgeMs() / 1000),
  });

  reply.setCookie(REFRESH_COOKIE, refreshToken, {
    ...cookieOptions,
    maxAge: Math.floor(getRefreshTokenMaxAgeMs() / 1000),
  });
}

export function clearAuthCookies(reply: FastifyReply) {
  reply.clearCookie(ACCESS_COOKIE, cookieOptions);
  reply.clearCookie(REFRESH_COOKIE, cookieOptions);
}

export function readAccessToken(request: FastifyRequest) {
  const authorization = request.headers.authorization;
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length).trim();
  }

  return request.cookies[ACCESS_COOKIE];
}

export function readRefreshToken(request: FastifyRequest) {
  return request.cookies[REFRESH_COOKIE] ?? (request.body as { refreshToken?: string } | undefined)?.refreshToken;
}
