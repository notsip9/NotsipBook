import type { FastifyPluginAsync } from "fastify";
import { AgentLiquidityBalanceType, WalletLedgerDirection } from "@prisma/client";
import { z } from "zod";
import { env } from "../../backend/src/lib/env";
import { unauthorized } from "../../backend/src/lib/errors";
import {
  createDedicatedRedisClient,
  ensureRedisConnection,
  isRedisConfigured,
} from "../../backend/src/lib/redis";
import { constantTimeTokenEqual } from "../../backend/src/lib/security";
import {
  getWalletStatus,
  getWalletSummary,
  createChatWalletTransfer,
  creditExternalDeposit,
  setWalletTransferPin,
  unlockWalletSummary,
} from "./lib/wallet-ledger";
import {
  adjustAgentLiquidity,
  createAgentCashOperation,
  getAgentOperationsDashboard,
  reverseAgentCashOperation,
} from "./lib/agent-operations";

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
  clientRequestId: z.string().min(8).max(120).optional(),
});

const externalDepositSchema = z.object({
  userId: z.string().uuid(),
  amountNotsip: z.union([z.string(), z.number()]),
  reference: z.string().min(8).max(120),
  provider: z.string().min(2).max(40).default("MTN_MOMO"),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const agentParamsSchema = z.object({
  agentId: z.string().uuid(),
});

const operationParamsSchema = z.object({
  operationId: z.string().uuid(),
});

const agentCashOperationSchema = z.object({
  type: z.enum(["CASH_IN", "CASH_OUT"]),
  agentId: z.string().uuid(),
  customerId: z.string().uuid(),
  initiatedById: z.string().uuid(),
  clientRequestId: z.string().uuid(),
  amountNotsip: z.union([z.string(), z.number()]),
  cashAmountRwf: z.union([z.string(), z.number()]),
  externalReference: z.string().max(120).optional(),
  note: z.string().max(500).optional(),
});

const liquidityAdjustmentSchema = z.object({
  agentId: z.string().uuid(),
  initiatedById: z.string().uuid(),
  clientRequestId: z.string().uuid(),
  balanceType: z.nativeEnum(AgentLiquidityBalanceType),
  direction: z.nativeEnum(WalletLedgerDirection),
  amount: z.union([z.string(), z.number()]),
  note: z.string().min(3).max(500),
});

const reversalSchema = z.object({
  reversedById: z.string().uuid(),
  reason: z.string().min(3).max(500),
});

const routes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/health", async (_request, reply) => {
    let databaseStatus: "ready" | "degraded" = "ready";
    let redisStatus: "disabled" | "ready" | "degraded" = "disabled";
    let redisProbe: string | null = null;

    try {
      await fastify.prisma.$queryRaw`SELECT 1`;
    } catch {
      databaseStatus = "degraded";
    }

    if (isRedisConfigured()) {
      const redis = createDedicatedRedisClient();
      if (redis) {
        try {
          const redisReady = await ensureRedisConnection(redis);
          redisStatus = redisReady ? "ready" : "degraded";
          redisProbe = redisReady ? "SET" : null;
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
        probe: redisProbe,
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

  fastify.post("/internal/momo/credit", async (request) => {
    const body = externalDepositSchema.parse(request.body);
    return creditExternalDeposit(fastify.prisma, body);
  });

  fastify.get("/internal/agents/:agentId/dashboard", async (request) => {
    const params = agentParamsSchema.parse(request.params);
    return getAgentOperationsDashboard(fastify.prisma, params.agentId);
  });

  fastify.post("/internal/agent-operations", async (request) => {
    const body = agentCashOperationSchema.parse(request.body);
    return createAgentCashOperation(fastify.prisma, body);
  });

  fastify.post("/internal/agent-liquidity/adjust", async (request) => {
    const body = liquidityAdjustmentSchema.parse(request.body);
    return adjustAgentLiquidity(fastify.prisma, body);
  });

  fastify.post("/internal/agent-operations/:operationId/reverse", async (request) => {
    const params = operationParamsSchema.parse(request.params);
    const body = reversalSchema.parse(request.body);
    return reverseAgentCashOperation(fastify.prisma, {
      operationId: params.operationId,
      reversedById: body.reversedById,
      reason: body.reason,
    });
  });
};

export default routes;
