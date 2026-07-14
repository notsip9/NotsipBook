import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export type MediaAccessTokenClaims = {
  sub: string;
  sessionId: string;
  exp: number;
  type: "media";
};

function encodeBase64Url(input: string | Buffer) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64Url(input: string) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${padding}`, "base64").toString("utf8");
}

function signPayload(payload: string) {
  return encodeBase64Url(createHmac("sha256", env.JWT_SECRET).update(payload).digest());
}

export function createMediaAccessToken(input: {
  sub: string;
  sessionId: string;
  ttlSeconds?: number;
}) {
  const exp = Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? env.MEDIA_ACCESS_TOKEN_TTL_SECONDS);
  const claims: MediaAccessTokenClaims = {
    sub: input.sub,
    sessionId: input.sessionId,
    exp,
    type: "media",
  };
  const payload = encodeBase64Url(JSON.stringify(claims));
  const signature = signPayload(payload);

  return {
    token: `${payload}.${signature}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyMediaAccessToken(token: string) {
  const [payload, signature] = token.split(".", 2);
  if (!payload || !signature) {
    return null;
  }

  const expectedSignature = signPayload(payload);
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const claims = JSON.parse(decodeBase64Url(payload)) as MediaAccessTokenClaims;
    if (
      !claims ||
      claims.type !== "media" ||
      typeof claims.sub !== "string" ||
      typeof claims.sessionId !== "string" ||
      typeof claims.exp !== "number"
    ) {
      return null;
    }

    if (claims.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return claims;
  } catch {
    return null;
  }
}
