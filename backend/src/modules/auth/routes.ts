import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { UserStatus } from "@prisma/client";
import { z } from "zod";
import { ensureAccountAccessAllowed } from "../../lib/account-status";
import { clearAuthCookies, readAccessToken, readRefreshToken, setAuthCookies } from "../../lib/cookies";
import { assertNotsipEmail, buildNotsipEmail, normalizeLoginIdentifier, normalizeUsername } from "../../lib/domain";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors";
import { createAuthSession, getActiveSessionUser } from "../../lib/sessions";
import {
  createOpaqueToken,
  getRefreshTokenExpiry,
  hashOpaqueToken,
  hashPassword,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from "../../lib/security";
import {
  defaultNotificationPreferences,
  defaultPrivacySettings,
  getLivePresenceByUserIds,
  getUserStats,
  selfUserSummarySelect,
} from "../../lib/users";
import { buildRuntimeConfig } from "../../lib/webrtc";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";

const registerSchema = z.object({
  username: z.string().min(3).max(32),
  email: z.string().email().optional(),
  password: z.string().min(8).max(128),
  bio: z.string().max(280).optional(),
  dateOfBirth: z.coerce.date().optional(),
  tokenTransport: z.enum(["cookie", "json"]).default("cookie"),
});

const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(8).max(128),
  tokenTransport: z.enum(["cookie", "json"]).default("cookie"),
});

const resetRequestSchema = z.object({
  identifier: z.string().min(3),
});

const resetConfirmSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8).max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(16).optional(),
  tokenTransport: z.enum(["cookie", "json"]).default("cookie"),
});

const authAttemptRateLimit = {
  max: 8,
  timeWindow: "1 minute",
} as const;

const authRefreshRateLimit = {
  max: 30,
  timeWindow: "1 minute",
} as const;

const passwordResetRateLimit = {
  max: 4,
  timeWindow: "10 minutes",
} as const;

const passwordResetRequestMessage = "If that account exists, a password reset token has been issued.";

function jsonTokenPayload(tokenTransport: "cookie" | "json", accessToken: string, refreshToken: string) {
  return tokenTransport === "json" ? { accessToken, refreshToken } : {};
}

const authRoutes: FastifyPluginAsync = async (fastify) => {
  async function withLiveSelfPresence<TUser extends { id: string; isOnline: boolean }>(user: TUser) {
    const livePresenceByUserId = await getLivePresenceByUserIds([user.id]);
    return {
      ...user,
      isOnline: livePresenceByUserId.get(user.id) ?? user.isOnline,
    };
  }

  async function resolveUserFromAccessToken(request: FastifyRequest) {
    const accessToken = readAccessToken(request);
    if (!accessToken) {
      return null;
    }

    try {
      const claims = await verifyAccessToken(accessToken);
      const user = await getActiveSessionUser(fastify.prisma, claims, selfUserSummarySelect);
      return user
        ? {
            user: await withLiveSelfPresence(user),
            sessionId: claims.sessionId,
          }
        : null;
    } catch {
      return null;
    }
  }

  async function rotateRefreshSession(
    request: FastifyRequest,
    reply: FastifyReply,
    tokenTransport: "cookie" | "json" = "cookie",
  ) {
    const refreshToken = readRefreshToken(request);
    if (!refreshToken) {
      return null;
    }

    const session = await fastify.prisma.refreshSession.findFirst({
      where: {
        tokenHash: hashOpaqueToken(refreshToken),
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      include: {
        user: {
          select: selfUserSummarySelect,
        },
      },
    });

    if (!session) {
      return null;
    }

    const accountAccess = await ensureAccountAccessAllowed(fastify.prisma, session.user);
    if (!accountAccess.allowed) {
      await fastify.prisma.refreshSession.updateMany({
        where: {
          id: session.id,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
      fastify.io.in(`session:${session.id}`).disconnectSockets(true);
      return null;
    }
    const activeUser = accountAccess.reactivated
      ? {
          ...session.user,
          status: UserStatus.ACTIVE,
          statusReason: null,
          suspendedUntil: null,
        }
      : session.user;

    // Rotate the refresh token in place so the logical session (and its live
    // socket room) stays stable while the expiry slides forward on every use.
    const nextRefreshToken = createOpaqueToken();
    const refreshedSession = await fastify.prisma.refreshSession.updateMany({
      where: {
        id: session.id,
        tokenHash: session.tokenHash,
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      data: {
        tokenHash: hashOpaqueToken(nextRefreshToken),
        expiresAt: getRefreshTokenExpiry(),
        lastUsedAt: new Date(),
      },
    });
    if (refreshedSession.count !== 1) {
      return null;
    }

    const nextAccessToken = await signAccessToken({
      sub: activeUser.id,
      email: activeUser.email,
      username: activeUser.username,
      role: activeUser.role,
      sessionId: session.id,
    });

    if (tokenTransport === "cookie") {
      setAuthCookies(reply, nextAccessToken, nextRefreshToken);
    }

    return {
      user: await withLiveSelfPresence(activeUser),
      accessToken: nextAccessToken,
      refreshToken: tokenTransport === "json" ? nextRefreshToken : undefined,
      sessionId: session.id,
    };
  }

  fastify.post("/auth/register", { config: { rateLimit: authAttemptRateLimit } }, async (request, reply) => {
    const body = registerSchema.parse(request.body);
    await assertPlatformFeatureEnabled(
      fastify.prisma,
      "account.registration",
      "New registrations are temporarily paused.",
    );
    const username = normalizeUsername(body.username);
    const email = body.email ? assertNotsipEmail(body.email) : buildNotsipEmail(username);

    if (email !== buildNotsipEmail(username)) {
      throw badRequest("Email must match the username identity, for example user@notsip.book.");
    }

    const existingUser = await fastify.prisma.user.findFirst({
      where: {
        OR: [{ username }, { email }],
      },
      select: { id: true },
    });

    if (existingUser) {
      throw conflict("That username is already registered.");
    }

    const passwordHash = await hashPassword(body.password);
    const user = await fastify.prisma.user.create({
      data: {
        username,
        email,
        passwordHash,
        bio: body.bio,
        dateOfBirth: body.dateOfBirth,
        privacySettings: defaultPrivacySettings,
        notificationPreferences: defaultNotificationPreferences,
        walletAccount: {
          create: {},
        },
      },
      select: {
        ...selfUserSummarySelect,
      },
    });

    const { accessToken, refreshToken, session } = await createAuthSession(fastify.prisma, user, request);
    if (body.tokenTransport === "cookie") {
      setAuthCookies(reply, accessToken, refreshToken);
    }

    return {
      user: await withLiveSelfPresence(user),
      stats: await getUserStats(fastify.prisma, user.id),
      runtime: buildRuntimeConfig(user.id, session.id),
      ...jsonTokenPayload(body.tokenTransport, accessToken, refreshToken),
    };
  });

  fastify.post("/auth/login", { config: { rateLimit: authAttemptRateLimit } }, async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const email = normalizeLoginIdentifier(body.identifier);

    const user = await fastify.prisma.user.findUnique({
      where: { email },
      select: {
        ...selfUserSummarySelect,
        passwordHash: true,
      },
    });

    if (!user || !(await verifyPassword(user.passwordHash, body.password))) {
      throw unauthorized("Invalid credentials.");
    }

    const accountAccess = await ensureAccountAccessAllowed(fastify.prisma, user);
    if (!accountAccess.allowed) {
      throw unauthorized(
        user.status === UserStatus.DISABLED
          ? "This account is unavailable. Contact support."
          : "This account is temporarily suspended.",
      );
    }
    const activeUser = accountAccess.reactivated
      ? {
          ...user,
          status: UserStatus.ACTIVE,
          statusReason: null,
          suspendedUntil: null,
        }
      : user;

    await fastify.prisma.user.update({
      where: { id: activeUser.id },
      data: {
        lastLogin: new Date(),
        lastActive: new Date(),
      },
    });

    const { accessToken, refreshToken, session } = await createAuthSession(
      fastify.prisma,
      {
        id: user.id,
        username: activeUser.username,
        email: activeUser.email,
        role: activeUser.role,
      },
      request,
    );

    if (body.tokenTransport === "cookie") {
      setAuthCookies(reply, accessToken, refreshToken);
    }

    const { passwordHash: _passwordHash, ...safeUser } = activeUser;
    return {
      user: await withLiveSelfPresence(safeUser),
      stats: await getUserStats(fastify.prisma, user.id),
      runtime: buildRuntimeConfig(user.id, session.id),
      ...jsonTokenPayload(body.tokenTransport, accessToken, refreshToken),
    };
  });

  fastify.post(
    "/auth/logout",
    {
      preHandler: fastify.authenticate,
    },
    async (request, reply) => {
      const sessionId = request.authUser?.sessionId;
      if (sessionId) {
        await fastify.prisma.refreshSession.updateMany({
          where: {
            id: sessionId,
            userId: request.authUser!.sub,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
          },
        });
        fastify.io.in(`session:${sessionId}`).disconnectSockets(true);
      }

      clearAuthCookies(reply);
      return { success: true };
    },
  );

  fastify.post("/auth/refresh", { config: { rateLimit: authRefreshRateLimit } }, async (request, reply) => {
    const body = refreshSchema.parse(request.body ?? {});
    const nextSession = await rotateRefreshSession(request, reply, body.tokenTransport);
    if (!nextSession) {
      clearAuthCookies(reply);
      throw unauthorized("Refresh token is invalid or expired.");
    }

    return {
      user: await withLiveSelfPresence(nextSession.user),
      stats: await getUserStats(fastify.prisma, nextSession.user.id),
      runtime: buildRuntimeConfig(nextSession.user.id, nextSession.sessionId),
      ...(body.tokenTransport === "json"
        ? {
            accessToken: nextSession.accessToken,
            refreshToken: nextSession.refreshToken,
          }
        : {}),
    };
  });

  fastify.get("/auth/session", async (request, reply) => {
    const accessUser = await resolveUserFromAccessToken(request);
    if (accessUser) {
      return {
        authenticated: true,
        user: await withLiveSelfPresence(accessUser.user),
        stats: await getUserStats(fastify.prisma, accessUser.user.id),
        runtime: buildRuntimeConfig(accessUser.user.id, accessUser.sessionId),
      };
    }

    const nextSession = await rotateRefreshSession(request, reply);
    if (nextSession) {
      return {
        authenticated: true,
        user: await withLiveSelfPresence(nextSession.user),
        stats: await getUserStats(fastify.prisma, nextSession.user.id),
        runtime: buildRuntimeConfig(nextSession.user.id, nextSession.sessionId),
      };
    }

    clearAuthCookies(reply);
    return {
      authenticated: false,
      user: null,
      stats: null,
      runtime: buildRuntimeConfig(),
    };
  });

  fastify.post("/auth/reset-password/request", { config: { rateLimit: passwordResetRateLimit } }, async (request) => {
    const body = resetRequestSchema.parse(request.body);
    const email = normalizeLoginIdentifier(body.identifier);
    const user = await fastify.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!user) {
      return {
        success: true,
        message: passwordResetRequestMessage,
      };
    }

    const plainToken = randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");
    await fastify.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashOpaqueToken(plainToken),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });

    return {
      success: true,
      message: passwordResetRequestMessage,
      resetToken: process.env.NODE_ENV === "production" ? undefined : plainToken,
    };
  });

  fastify.post("/auth/reset-password/confirm", { config: { rateLimit: authAttemptRateLimit } }, async (request, reply) => {
    const body = resetConfirmSchema.parse(request.body);
    const newPasswordHash = await hashPassword(body.newPassword);
    const resetToken = await fastify.prisma.passwordResetToken.findFirst({
      where: {
        tokenHash: hashOpaqueToken(body.token),
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!resetToken) {
      throw notFound("Reset token is invalid or expired.");
    }

    const activeSessionIds = (
      await fastify.prisma.refreshSession.findMany({
        where: {
          userId: resetToken.userId,
          revokedAt: null,
        },
        select: {
          id: true,
        },
      })
    ).map((session) => session.id);

    const now = new Date();
    await fastify.prisma.$transaction(async (tx) => {
      const consumedToken = await tx.passwordResetToken.updateMany({
        where: {
          id: resetToken.id,
          usedAt: null,
        },
        data: {
          usedAt: now,
        },
      });

      if (consumedToken.count !== 1) {
        throw notFound("Reset token is invalid or expired.");
      }

      await tx.user.update({
        where: { id: resetToken.userId },
        data: {
          passwordHash: newPasswordHash,
        },
      });
      await tx.refreshSession.updateMany({
        where: {
          userId: resetToken.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });
    });

    activeSessionIds.forEach((sessionId) => {
      fastify.io.in(`session:${sessionId}`).disconnectSockets(true);
    });
    clearAuthCookies(reply);
    return { success: true };
  });

  fastify.get(
    "/auth/me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const user = await fastify.prisma.user.findUniqueOrThrow({
        where: { id: request.authUser!.sub },
        select: selfUserSummarySelect,
      });

      return {
        user: await withLiveSelfPresence(user),
        stats: await getUserStats(fastify.prisma, user.id),
        runtime: buildRuntimeConfig(user.id, request.authUser!.sessionId),
      };
    },
  );

  fastify.post(
    "/auth/cross-app/verify",
    {
      config: {
        rateLimit: authRefreshRateLimit,
      },
    },
    async (request, reply) => {
      const token = readAccessToken(request);
      if (!token) {
        return reply.code(401).send({ valid: false, error: "No token provided" });
      }

      try {
        const claims = await verifyAccessToken(token);
        const user = await getActiveSessionUser(fastify.prisma, claims, {
          id: true,
          username: true,
          email: true,
          role: true,
          profilePictureUrl: true,
        });

        if (!user) {
          return reply.code(401).send({ valid: false, error: "Session not found" });
        }

        return {
          valid: true,
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role,
            profilePictureUrl: user.profilePictureUrl,
          },
          claims: {
            sub: claims.sub,
            email: claims.email,
            username: claims.username,
            role: claims.role,
            sessionId: claims.sessionId,
          },
        };
      } catch (error) {
        return reply.code(401).send({ valid: false, error: "Invalid token" });
      }
    },
  );
};

export default authRoutes;
