import { UserRole } from "@prisma/client";
import argon2 from "argon2";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

const jwtSecret = new TextEncoder().encode(env.JWT_SECRET);

async function getJose() {
  return import("jose");
}

export type AccessTokenClaims = {
  sub: string;
  email: string;
  username: string;
  role: UserRole;
  sessionId: string;
};

export async function hashPassword(password: string) {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string) {
  return argon2.verify(hash, password);
}

export async function signAccessToken(payload: AccessTokenClaims) {
  const { SignJWT } = await getJose();

  return new SignJWT({
    email: payload.email,
    username: payload.username,
    role: payload.role,
    sessionId: payload.sessionId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_MINUTES}m`)
    .sign(jwtSecret);
}

export async function verifyAccessToken(token: string) {
  const { jwtVerify } = await getJose();
  const result = await jwtVerify(token, jwtSecret, {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
  });

  return {
    sub: result.payload.sub!,
    email: String(result.payload.email),
    username: String(result.payload.username),
    role: result.payload.role as UserRole,
    sessionId: String(result.payload.sessionId),
  } satisfies AccessTokenClaims;
}

export function createOpaqueToken(size = 48) {
  return randomBytes(size).toString("base64url");
}

export function hashOpaqueToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function constantTimeTokenEqual(receivedToken: string, expectedToken: string) {
  const receivedDigest = createHash("sha256").update(receivedToken).digest();
  const expectedDigest = createHash("sha256").update(expectedToken).digest();
  return timingSafeEqual(receivedDigest, expectedDigest);
}

export function getRefreshTokenExpiry() {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export function getAccessTokenMaxAgeMs() {
  return env.ACCESS_TOKEN_TTL_MINUTES * 60 * 1000;
}

export function getRefreshTokenMaxAgeMs() {
  return env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
}
