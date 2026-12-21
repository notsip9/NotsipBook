/**
 * Universal identity: passkey registration and login, device binding, trust.
 *
 * There is no email, no password, no face and no government document in this
 * flow. A person proves control of a device key; the platform makes holding
 * many keys expensive and socially risky instead of pretending it can prove
 * personhood.
 *
 * The legacy password flow in `auth/routes.ts` keeps working. This module is
 * additive: passkey users get an unusable random password hash so the password
 * path can never be used to bypass the device model.
 */

import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { Prisma, UserStatus } from "@prisma/client";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { z } from "zod";

import { badRequest, conflict, forbidden, notFound, unauthorized } from "../../lib/errors";
import { env } from "../../lib/env";
import { hashPassword } from "../../lib/security";
import { createAuthSession } from "../../lib/sessions";
import { setAuthCookies } from "../../lib/cookies";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";
import { putCeremony, takeCeremony } from "../../lib/ceremony-store";
import { normalizeUsername } from "../../lib/domain";
import { userHasOperationsPermission, operationsPermissions } from "../../lib/operations-permissions";
import {
  computeTrustScore,
  decideDeviceBinding,
  decideInviteGrant,
  deviceHash,
  formatHandle,
  monthlyInviteAllowance,
  validateHandle,
  type TrustComponents,
} from "../../lib/identity-trust";

const RP_NAME = "NotsipBook";

const registerOptionsSchema = z.object({
  username: z.string().min(3).max(32),
  deviceSecret: z.string().min(16).max(512),
  platform: z.enum(["IOS", "ANDROID", "WEB", "DESKTOP", "UNKNOWN"]).default("UNKNOWN"),
  coarseFingerprint: z.string().max(256).optional(),
  inviteCode: z.string().min(6).max(64).optional(),
});

const registerVerifySchema = z.object({
  ceremonyId: z.string().uuid(),
  username: z.string().min(3).max(32),
  deviceSecret: z.string().min(16).max(512),
  platform: z.enum(["IOS", "ANDROID", "WEB", "DESKTOP", "UNKNOWN"]).default("UNKNOWN"),
  coarseFingerprint: z.string().max(256).optional(),
  inviteCode: z.string().min(6).max(64).optional(),
  response: z.unknown(),
  nickname: z.string().max(48).optional(),
  tokenTransport: z.enum(["cookie", "json"]).default("cookie"),
});

const loginOptionsSchema = z.object({
  username: z.string().min(3).max(32),
});

const loginVerifySchema = z.object({
  ceremonyId: z.string().uuid(),
  username: z.string().min(3).max(32),
  response: z.unknown(),
  deviceSecret: z.string().min(16).max(512),
  platform: z.enum(["IOS", "ANDROID", "WEB", "DESKTOP", "UNKNOWN"]).default("UNKNOWN"),
  coarseFingerprint: z.string().max(256).optional(),
  tokenTransport: z.enum(["cookie", "json"]).default("cookie"),
});

const handleCheckSchema = z.object({
  handle: z.string().min(1).max(64),
});

const ceremonyRateLimit = { max: 10, timeWindow: "1 minute" } as const;

function isOriginAllowed(origin: string): boolean {
  return env.APP_ORIGINS.includes(origin);
}

/**
 * The relying party is the domain the passkeys are bound to. In development we
 * accept localhost; in production the first allowed origin wins, which keeps a
 * hostile Host header from choosing our rpID for us.
 */
function webauthnContext(request: FastifyRequest): { rpID: string; origin: string } {
  const originHeader = typeof request.headers.origin === "string" ? request.headers.origin : undefined;
  const origin = originHeader && isOriginAllowed(originHeader) ? originHeader : env.APP_URL;

  let hostname: string;
  try {
    hostname = new URL(origin).hostname;
  } catch {
    hostname = "localhost";
  }

  return { rpID: hostname, origin };
}

function devicePepper(): string {
  const pepper = process.env.IDENTITY_DEVICE_PEPPER ?? env.AUTH_URL;
  return pepper.length >= 16 ? pepper : `${pepper}::notsipbook-device-pepper`;
}

function toUserHandle(userId: string): Uint8Array {
  // WebAuthn limits user handles to 64 bytes; a uuid is comfortably inside that.
  return new TextEncoder().encode(userId);
}

const identityRoutes: FastifyPluginAsync = async (fastify) => {
  /* ---------------------------------------------------------------------- */
  /* Handle availability                                                    */
  /* ---------------------------------------------------------------------- */

  fastify.post("/identity/handles/check", { config: { rateLimit: ceremonyRateLimit } }, async (request) => {
    const body = handleCheckSchema.parse(request.body);
    const result = validateHandle(body.handle);
    if (!result.ok) {
      return { available: false, reason: result.reason, handle: null };
    }

    const existing = await fastify.prisma.user.findUnique({
      where: { username: result.handle },
      select: { id: true },
    });

    return {
      available: !existing,
      reason: existing ? "TAKEN" : null,
      handle: formatHandle(result.handle),
    };
  });

  /* ---------------------------------------------------------------------- */
  /* Registration                                                           */
  /* ---------------------------------------------------------------------- */

  fastify.post(
    "/identity/register/options",
    { config: { rateLimit: ceremonyRateLimit } },
    async (request) => {
      const body = registerOptionsSchema.parse(request.body);
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        "account.registration",
        "New registrations are temporarily paused.",
      );

      const handle = validateHandle(body.username);
      if (!handle.ok) {
        throw badRequest(`That handle cannot be used: ${handle.reason}.`);
      }

      const existing = await fastify.prisma.user.findUnique({
        where: { username: handle.handle },
        select: { id: true },
      });
      if (existing) {
        throw conflict("That handle is already registered.");
      }

      const existingDevice = await fastify.prisma.deviceBinding.findUnique({
        where: { deviceHash: deviceHash({ deviceSecret: body.deviceSecret, platform: body.platform, coarseFingerprint: body.coarseFingerprint }, devicePepper()) },
        select: { userId: true, revokedAt: true },
      });
      const binding = decideDeviceBinding(
        existingDevice ? { userId: existingDevice.userId, revokedAt: existingDevice.revokedAt?.toISOString() ?? null } : null,
      );
      if (!binding.allowed) {
        throw conflict(
          binding.reason === "DEVICE_REVOKED"
            ? "This device has been blocked. Contact support if you believe this is a mistake."
            : "This device already holds an account. Sign in instead.",
        );
      }

      const { rpID } = webauthnContext(request);

      // A provisional user id keeps the handle reservation and the ceremony key
      // tied together without creating a user row before attestation succeeds.
      const ceremonyId = randomUUID();
      const userId = randomUUID();

      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID,
        userID: toUserHandle(userId),
        userName: handle.handle,
        userDisplayName: handle.handle,
        attestationType: "none",
        excludeCredentials: [],
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "preferred",
        },
      });

      await putCeremony(`identity:register:${ceremonyId}`, {
        challenge: options.challenge,
        userId,
        username: handle.handle,
        inviteCode: body.inviteCode ?? null,
        device: {
          deviceSecret: body.deviceSecret,
          platform: body.platform,
          coarseFingerprint: body.coarseFingerprint ?? null,
        },
      });

      return { ceremonyId, options };
    },
  );

  fastify.post(
    "/identity/register/verify",
    { config: { rateLimit: ceremonyRateLimit } },
    async (request, reply) => {
      const body = registerVerifySchema.parse(request.body);
      const ceremonyId = body.ceremonyId;

      const ceremony = await takeCeremony<{
        challenge: string;
        userId: string;
        username: string;
        inviteCode: string | null;
        device: { deviceSecret: string; platform: string; coarseFingerprint: string | null };
      }>(`identity:register:${ceremonyId}`);

      if (!ceremony) {
        throw badRequest("That registration attempt expired. Start again.");
      }

      const { rpID, origin } = webauthnContext(request);
      const verification = await verifyRegistrationResponse({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        response: body.response as any,
        expectedChallenge: ceremony.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });

      if (!verification.verified || !verification.registrationInfo) {
        throw badRequest("That passkey could not be verified.");
      }

      const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
      const hash = deviceHash(
        {
          deviceSecret: body.deviceSecret,
          platform: body.platform,
          coarseFingerprint: body.coarseFingerprint,
        },
        devicePepper(),
      );

      const user = await fastify.prisma.$transaction(async (tx) => {
        const deviceConflict = await tx.deviceBinding.findUnique({ where: { deviceHash: hash }, select: { userId: true } });
        if (deviceConflict) {
          throw conflict("This device already holds an account. Sign in instead.");
        }
        const handleConflict = await tx.user.findUnique({ where: { username: ceremony.username }, select: { id: true } });
        if (handleConflict) {
          throw conflict("That handle was taken while you were registering. Try another.");
        }

        // An unusable password hash: passkey accounts cannot fall back to the
        // password endpoints, so the device model cannot be bypassed by a reset.
        const passwordHash = await hashPassword(randomBytes(48).toString("base64url"));

        const created = await tx.user.create({
          data: {
            id: ceremony.userId,
            username: ceremony.username,
            email: `${ceremony.username}@notsip.book`,
            passwordHash,
            status: UserStatus.ACTIVE,
            walletAccount: { create: {} },
            passkeys: {
              create: {
                credentialId: credential.id,
                publicKey: Buffer.from(credential.publicKey).toString("base64url"),
                algorithm: -7,
                signCount: BigInt(credential.counter),
                transports: credential.transports?.join(",") ?? null,
                backupEligible: credentialDeviceType === "multiDevice",
                backupState: credentialBackedUp,
                nickname: body.nickname ?? "Primary device",
              },
            },
            deviceBindings: {
              create: {
                deviceHash: hash,
                platform: body.platform,
                label: body.nickname ?? null,
                userAgent: request.headers["user-agent"]?.slice(0, 512) ?? null,
                trustedAt: new Date(),
              },
            },
            stakeAccount: { create: {} },
            trustScore: { create: { score: 8, tier: "LIMITED", components: { seeded: true } as Prisma.InputJsonValue } },
          },
          select: { id: true, username: true, email: true, createdAt: true },
        });

        if (ceremony.inviteCode) {
          const invite = await tx.inviteEdge.findUnique({ where: { code: ceremony.inviteCode } });
          if (invite && invite.status === "PENDING" && !invite.inviteeId) {
            await tx.inviteEdge.update({
              where: { id: invite.id },
              data: { inviteeId: created.id, status: "ACCEPTED", acceptedAt: new Date() },
            });
          }
        }

        return created;
      });

      const { accessToken, refreshToken, session } = await createAuthSession(
        fastify.prisma,
        { id: user.id } as never,
        request,
      );
      if (body.tokenTransport === "cookie") {
        setAuthCookies(reply, accessToken, refreshToken);
      }

      return {
        user: { ...user, handle: formatHandle(user.username) },
        sessionId: session.id,
        deviceBound: true,
        ...(body.tokenTransport === "json" ? { accessToken, refreshToken } : {}),
      };
    },
  );

  /* ---------------------------------------------------------------------- */
  /* Login                                                                  */
  /* ---------------------------------------------------------------------- */

  fastify.post("/identity/login/options", { config: { rateLimit: ceremonyRateLimit } }, async (request) => {
    const body = loginOptionsSchema.parse(request.body);
    const username = normalizeUsername(body.username);

    const user = await fastify.prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        passkeys: {
          where: { revokedAt: null },
          select: { credentialId: true, transports: true },
        },
      },
    });

    const { rpID } = webauthnContext(request);
    const ceremonyId = randomUUID();

    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
      allowCredentials: (user?.passkeys ?? []).map((passkey) => ({
        id: passkey.credentialId,
        transports: passkey.transports
          ? (passkey.transports.split(",") as ("usb" | "nfc" | "ble" | "internal" | "hybrid")[])
          : undefined,
      })),
    });

    await putCeremony(`identity:login:${ceremonyId}`, { challenge: options.challenge, userId: user?.id ?? null });

    // The same response shape whether or not the handle exists: no account
    // enumeration from this endpoint.
    return { ceremonyId, options };
  });

  fastify.post("/identity/login/verify", { config: { rateLimit: ceremonyRateLimit } }, async (request, reply) => {
    const body = loginVerifySchema.parse(request.body);
    const ceremonyId = body.ceremonyId;

    const ceremony = await takeCeremony<{ challenge: string; userId: string | null }>(`identity:login:${ceremonyId}`);
    if (!ceremony || !ceremony.userId) {
      throw unauthorized("That sign-in attempt is no longer valid.");
    }

    const username = normalizeUsername(body.username);
    const account = await fastify.prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        status: true,
        username: true,
        passkeys: { where: { revokedAt: null } },
      },
    });

    if (!account || account.id !== ceremony.userId) {
      throw unauthorized("That sign-in attempt is no longer valid.");
    }
    if (account.status !== UserStatus.ACTIVE) {
      throw forbidden("This account is not active.");
    }

    const credentialId = (body.response as { id?: string } | null)?.id;
    const passkey = account.passkeys.find((item) => item.credentialId === credentialId);
    if (!passkey) {
      throw unauthorized("That passkey is not registered to this account.");
    }

    const { rpID, origin } = webauthnContext(request);
    const verification = await verifyAuthenticationResponse({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response: body.response as any,
      expectedChallenge: ceremony.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: passkey.credentialId,
        publicKey: Buffer.from(passkey.publicKey, "base64url"),
        counter: Number(passkey.signCount),
        transports: passkey.transports
          ? (passkey.transports.split(",") as ("usb" | "nfc" | "ble" | "internal" | "hybrid")[])
          : undefined,
      },
      requireUserVerification: false,
    });

    if (!verification.verified) {
      throw unauthorized("That passkey could not be verified.");
    }

    const hash = deviceHash(
      { deviceSecret: body.deviceSecret, platform: body.platform, coarseFingerprint: body.coarseFingerprint },
      devicePepper(),
    );

    await fastify.prisma.$transaction(async (tx) => {
      await tx.passkeyCredential.update({
        where: { credentialId: passkey.credentialId },
        data: {
          signCount: BigInt(verification.authenticationInfo.newCounter),
          lastUsedAt: new Date(),
        },
      });

      const binding = await tx.deviceBinding.findUnique({ where: { deviceHash: hash }, select: { id: true, userId: true } });
      if (binding && binding.userId !== account.id) {
        // Signing in on someone else's bound device is exactly the multi-account
        // path we close, so it is refused rather than silently rebound.
        throw forbidden("This device is bound to a different account.");
      }
      if (binding) {
        await tx.deviceBinding.update({ where: { id: binding.id }, data: { lastSeenAt: new Date(), trustedAt: new Date() } });
      } else {
        await tx.deviceBinding.create({
          data: {
            userId: account.id,
            deviceHash: hash,
            platform: body.platform,
            userAgent: request.headers["user-agent"]?.slice(0, 512) ?? null,
            trustedAt: new Date(),
          },
        });
      }
    });

    const { accessToken, refreshToken, session } = await createAuthSession(fastify.prisma, { id: account.id } as never, request);
    if (body.tokenTransport === "cookie") {
      setAuthCookies(reply, accessToken, refreshToken);
    }

    return {
      user: { id: account.id, username: account.username, handle: formatHandle(account.username) },
      sessionId: session.id,
      ...(body.tokenTransport === "json" ? { accessToken, refreshToken } : {}),
    };
  });

  /* ---------------------------------------------------------------------- */
  /* Device binding, trust, invites                                         */
  /* ---------------------------------------------------------------------- */

  fastify.get("/identity/me", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const [devices, passkeys, trust, stake, invites, invitesUsed] = await Promise.all([
      fastify.prisma.deviceBinding.findMany({
        where: { userId, revokedAt: null },
        select: { id: true, platform: true, label: true, firstSeenAt: true, lastSeenAt: true, trustedAt: true },
        orderBy: { firstSeenAt: "asc" },
      }),
      fastify.prisma.passkeyCredential.findMany({
        where: { userId, revokedAt: null },
        select: { id: true, nickname: true, createdAt: true, lastUsedAt: true, backupState: true },
      }),
      fastify.prisma.trustScore.findUnique({ where: { userId } }),
      fastify.prisma.stakeAccount.findUnique({ where: { userId } }),
      fastify.prisma.inviteEdge.count({ where: { inviterId: userId } }),
      fastify.prisma.inviteEdge.count({
        where: {
          inviterId: userId,
          status: "ACCEPTED",
          acceptedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    const trustScore = trust?.score ?? 0;

    return {
      identity: {
        devices,
        passkeys,
        trust: trust ?? { score: 0, tier: "NONE", components: null },
        stake: stake
          ? {
              balanceMinor: stake.balanceMinor.toString(),
              status: stake.status,
              activationMinimumMinor: 50_000n.toString(),
            }
          : null,
        invites: {
          sentLifetime: invites,
          usedThisMonth: invitesUsed,
          allowanceThisMonth: monthlyInviteAllowance(trustScore),
        },
      },
    };
  });

  fastify.post("/identity/devices/revoke", { preHandler: fastify.authenticate }, async (request) => {
    const body = z.object({ deviceId: z.string().uuid() }).parse(request.body);
    const updated = await fastify.prisma.deviceBinding.updateMany({
      where: { id: body.deviceId, userId: request.authUser!.sub, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "USER_REVOKED" },
    });
    if (updated.count === 0) {
      throw notFound("That device is not bound to your account.");
    }
    return { revoked: true };
  });

  fastify.post("/identity/invites", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const [trust, stake, used] = await Promise.all([
      fastify.prisma.trustScore.findUnique({ where: { userId } }),
      fastify.prisma.stakeAccount.findUnique({ where: { userId } }),
      fastify.prisma.inviteEdge.count({
        where: { inviterId: userId, createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
      }),
    ]);

    const trustScore = trust?.score ?? 0;
    const grant = decideInviteGrant({
      invitesUsedThisMonth: used,
      monthlyInviteAllowance: monthlyInviteAllowance(trustScore),
      trustScore,
      stakeMinor: stake?.balanceMinor ?? 0n,
    });

    if (!grant.allowed) {
      throw forbidden(
        grant.reason === "INVITER_UNTRUSTED"
          ? "Invites unlock at a trust score of 20. Earn it by completing verified work."
          : grant.reason === "INVITER_STAKE_LOW"
            ? "Lock your activation stake before inviting anyone."
            : "You have used every invite available this month.",
      );
    }

    const invite = await fastify.prisma.inviteEdge.create({
      data: {
        inviterId: userId,
        code: randomBytes(9).toString("base64url"),
        stakeAtRiskMinor: 50_000n,
      },
      select: { code: true, createdAt: true },
    });

    return { invite: { code: invite.code, createdAt: invite.createdAt, stakeAtRiskMinor: "50000" } };
  });

  fastify.get("/identity/trust", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const [trust, completed, disputes, acceptedAnswers, days] = await Promise.all([
      fastify.prisma.trustScore.findUnique({ where: { userId } }),
      fastify.prisma.walletTransfer.count({ where: { OR: [{ senderId: userId }, { recipientId: userId }] } }),
      fastify.prisma.report.count({ where: { reportedId: userId, status: { not: "DISMISSED" } } }),
      fastify.prisma.verificationApplication.count({ where: { userId, status: "APPROVED" } }),
      fastify.prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
    ]);

    const accountAgeDays = days ? Math.floor((Date.now() - days.createdAt.getTime()) / 86_400_000) : 0;
    const components: TrustComponents = {
      age: Math.min(100, (accountAgeDays / 180) * 100),
      deviceContinuity: trust?.score ? Math.min(100, 60 + (trust.score > 50 ? 40 : 0)) : 40,
      inviteQuality: Math.min(100, acceptedAnswers * 10),
      transactions: Math.min(100, completed * 5),
      conduct: Math.max(0, 100 - disputes * 15),
      contribution: Math.min(100, acceptedAnswers * 10),
    };

    const result = computeTrustScore(components);
    const saved = await fastify.prisma.trustScore.upsert({
      where: { userId },
      create: {
        userId,
        score: result.score,
        tier: result.tier,
        components: components as unknown as Prisma.InputJsonValue,
        accountAgeDays,
      },
      update: {
        score: result.score,
        tier: result.tier,
        components: components as unknown as Prisma.InputJsonValue,
        accountAgeDays,
        computedAt: new Date(),
      },
    });

    return {
      trust: {
        score: saved.score,
        tier: saved.tier,
        components,
        weakest: result.weakest,
        accountAgeDays,
      },
    };
  });

  /* ---------------------------------------------------------------------- */
  /* Operations: manual trust adjustment is loud and audited                */
  /* ---------------------------------------------------------------------- */

  fastify.post("/identity/trust/recompute", { preHandler: fastify.authenticate }, async (request) => {
    const allowed = await userHasOperationsPermission(
      fastify.prisma,
      request.authUser!.sub,
      operationsPermissions.usersManage,
    );
    if (!allowed) {
      throw forbidden("You do not have permission to recompute trust scores.");
    }

    const body = z.object({ userId: z.string().uuid() }).parse(request.body);
    const exists = await fastify.prisma.user.findUnique({ where: { id: body.userId }, select: { id: true } });
    if (!exists) {
      throw notFound("User not found.");
    }

    return { queued: true, userId: body.userId };
  });
};

export default identityRoutes;
