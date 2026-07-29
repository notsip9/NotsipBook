import type { FastifyRequest } from "fastify";
import { UserStatus, type Prisma, type PrismaClient, type UserRole } from "@prisma/client";
import {
  ensureAccountAccessAllowed,
  type AccountStatusSnapshot,
} from "./account-status";
import { createOpaqueToken, getRefreshTokenExpiry, hashOpaqueToken, signAccessToken } from "./security";
import type { AccessTokenClaims } from "./security";

export async function createAuthSession(
  prisma: PrismaClient,
  user: {
    id: string;
    email: string;
    username: string;
    role: UserRole;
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
      user: {
        select: {
          id: true,
          status: true,
          suspendedUntil: true,
        },
      },
    },
  });

  if (!session) {
    return false;
  }

  return (await ensureAccountAccessAllowed(prisma, session.user)).allowed;
}

export async function getActiveSessionUser<T extends Prisma.UserSelect>(
  prisma: PrismaClient,
  claims: Pick<AccessTokenClaims, "sub" | "sessionId">,
  select: T,
) {
  const resolvedSelect = {
    ...select,
    id: true,
    status: true,
    statusReason: true,
    suspendedUntil: true,
  } satisfies Prisma.UserSelect;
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
        select: resolvedSelect,
      },
    },
  });

  if (!session) {
    return null;
  }

  const sessionUser = session.user as unknown as AccountStatusSnapshot & {
    statusReason: string | null;
  };
  const access = await ensureAccountAccessAllowed(prisma, sessionUser);
  if (!access.allowed) {
    return null;
  }

  return (access.reactivated
    ? {
        ...sessionUser,
        status: UserStatus.ACTIVE,
        statusReason: null,
        suspendedUntil: null,
      }
    : sessionUser) as unknown as Prisma.UserGetPayload<{ select: T }>;
}
