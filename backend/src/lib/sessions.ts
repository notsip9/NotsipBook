import type { FastifyRequest } from "fastify";
import type { Prisma, PrismaClient } from "@prisma/client";
import { createOpaqueToken, getRefreshTokenExpiry, hashOpaqueToken, signAccessToken } from "./security";
import type { AccessTokenClaims } from "./security";

export async function createAuthSession(
  prisma: PrismaClient,
  user: {
    id: string;
    email: string;
    username: string;
    role: "USER" | "MODERATOR" | "ADMIN";
  },
  request: FastifyRequest,
) {
  const refreshToken = createOpaqueToken();
  const session = await prisma.refreshSession.create({
    data: {
      userId: user.id,
      tokenHash: hashOpaqueToken(refreshToken),
      expiresAt: getRefreshTokenExpiry(),
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
      lastUsedAt: new Date(),
    },
  });

  const accessToken = await signAccessToken({
    sub: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    sessionId: session.id,
  });

  return { accessToken, refreshToken, session };
}

export async function isAccessSessionActive(prisma: PrismaClient, claims: Pick<AccessTokenClaims, "sub" | "sessionId">) {
  const session = await prisma.refreshSession.findFirst({
    where: {
      id: claims.sessionId,
      userId: claims.sub,
      revokedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
    select: {
      id: true,
    },
  });

  return Boolean(session);
}

export async function getActiveSessionUser<T extends Prisma.UserSelect>(
  prisma: PrismaClient,
  claims: Pick<AccessTokenClaims, "sub" | "sessionId">,
  select: T,
) {
  const session = await prisma.refreshSession.findFirst({
    where: {
      id: claims.sessionId,
      userId: claims.sub,
      revokedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
    select: {
      user: {
        select,
      },
    },
  });

  return session?.user ?? null;
}
