import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { env } from "../../backend/src/lib/env";
import { unauthorized } from "../../backend/src/lib/errors";
import { createDedicatedRedisClient, isRedisConfigured } from "../../backend/src/lib/redis";
import { constantTimeTokenEqual } from "../../backend/src/lib/security";
import {
  getWalletStatus,
  getWalletSummary,
  createChatWalletTransfer,
  setWalletTransferPin,
  unlockWalletSummary,
} from "./lib/wallet-ledger";

const internalAuthHeaderSchema = z.string().min(1);

function assertInternalAuth(request: {
  headers: Record<string, string | string[] | undefined>;
}) {
  const authorization = internalAuthHeaderSchema.parse(request.headers.authorization);
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!constantTimeTokenEqual(token, env.INTERNAL_SERVICE_TOKEN)) {
    throw unauthorized();
  }
}

const userParamsSchema = z.object({
  userId: z.string().uuid(),
});

const pinSchema = z.object({
  pin: z.string(),
  confirmPin: z.string().optional(),
  currentPin: z.string().optional(),
});

const unlockSchema = z.object({
  pin: z.string(),
});

const transferSchema = z.object({
  senderId: z.string().uuid(),
  chatId: z.string().uuid(),
  amount: z.union([z.string(), z.number()]),
  pin: z.string(),
});

const routes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/health", async (_request, reply) => {
    let databaseStatus: "ready" | "degraded" = "ready";
    let redisStatus: "disabled" | "ready" | "degraded" = "disabled";
    let redisPing: string | null = null;

    try {
      await fastify.prisma.$queryRaw`SELECT 1`;
    } catch {
      databaseStatus = "degraded";
    }

    if (isRedisConfigured()) {
      const redis = createDedicatedRedisClient();
      if (redis) {
        try {
          redisPing = await redis.ping();
          redisStatus = redisPing === "PONG" ? "ready" : "degraded";
        } catch {
          redisStatus = "degraded";
        } finally {
          await redis.quit().catch(() => redis.disconnect());
        }
      }
    }

    if (databaseStatus !== "ready") {
      reply.code(503);
    }

    return {
      status: databaseStatus === "ready" ? "ok" : "degraded",
      service: "notsipbook-wallet",
      database: {
        status: databaseStatus,
      },
      redis: {
        configured: isRedisConfigured(),
        status: redisStatus,
        ping: redisPing,
      },
    };
  });

  fastify.addHook("preHandler", async (request) => {
    if (request.url === "/health") {
      return;
    }

    assertInternalAuth(request);
  });

  fastify.get("/internal/users/:userId/wallet", async (request) => {
    const params = userParamsSchema.parse(request.params);
    return getWalletSummary(fastify.prisma, params.userId);
  });

  fastify.get("/internal/users/:userId/wallet/status", async (request) => {
    const params = userParamsSchema.parse(request.params);
    return getWalletStatus(fastify.prisma, params.userId);
  });

  fastify.post("/internal/users/:userId/wallet/pin", async (request) => {
    const params = userParamsSchema.parse(request.params);
    const body = pinSchema.parse(request.body);
    return setWalletTransferPin(fastify.prisma, {
      userId: params.userId,
      pin: body.pin,
      confirmPin: body.confirmPin,
      currentPin: body.currentPin,
    });
  });

  fastify.post("/internal/users/:userId/wallet/unlock", async (request) => {
    const params = userParamsSchema.parse(request.params);
    const body = unlockSchema.parse(request.body);
    return unlockWalletSummary(fastify.prisma, {
      userId: params.userId,
      pin: body.pin,
    });
  });

  fastify.post("/internal/transfers/chat", async (request) => {
    const body = transferSchema.parse(request.body);
    return createChatWalletTransfer(fastify.prisma, body);
  });
};

export default routes;
