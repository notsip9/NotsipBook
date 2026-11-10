import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  createWalletChatTransfer,
  getWalletStatusForUser,
  getWalletSummaryForUser,
  setWalletTransferPinForUser,
  unlockWalletForUser,
} from "../../lib/wallet-client";
import { materializeWalletTransferMessage } from "../../lib/wallet-materializer";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";

const pinSchema = z.object({
  pin: z.string(),
  confirmPin: z.string().optional(),
  currentPin: z.string().optional(),
});

const chatTransferSchema = z.object({
  chatId: z.string().uuid(),
  amount: z.union([z.string(), z.number()]),
  pin: z.string(),
});

const unlockSchema = z.object({
  pin: z.string(),
});

function readIdempotencyKey(request: { headers: Record<string, string | string[] | undefined> }) {
  const raw = request.headers["idempotency-key"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim().slice(0, 120);
  return trimmed.length >= 8 ? trimmed : undefined;
}

const walletPinRateLimit = {
  max: 10,
  timeWindow: "1 minute",
} as const;

const walletTransferRateLimit = {
  max: 20,
  timeWindow: "1 minute",
} as const;

const walletRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/wallet",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => getWalletSummaryForUser(request.authUser!.sub),
  );

  fastify.get(
    "/wallet/status",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => getWalletStatusForUser(request.authUser!.sub),
  );

  fastify.post(
    "/wallet/pin",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: walletPinRateLimit,
      },
    },
    async (request) => {
      const body = pinSchema.parse(request.body);
      return setWalletTransferPinForUser({
        userId: request.authUser!.sub,
        pin: body.pin,
        confirmPin: body.confirmPin,
        currentPin: body.currentPin,
      });
    },
  );

  fastify.post(
    "/wallet/unlock",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: walletPinRateLimit,
      },
    },
    async (request) => {
      const body = unlockSchema.parse(request.body);
      return unlockWalletForUser({
        userId: request.authUser!.sub,
        pin: body.pin,
      });
    },
  );

  fastify.post(
    "/wallet/transfers/chat",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: walletTransferRateLimit,
      },
    },
    async (request) => {
      const body = chatTransferSchema.parse(request.body);
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        "wallet.transfers",
        "NotsipBooks transfers are temporarily unavailable.",
      );
      const result = await createWalletChatTransfer({
        senderId: request.authUser!.sub,
        chatId: body.chatId,
        amount: body.amount,
        pin: body.pin,
        clientRequestId: readIdempotencyKey(request),
      });

      const materialized = await materializeWalletTransferMessage(fastify.prisma, result.transfer.id, fastify.io);
      const message = materialized?.senderPayload ?? null;

      return {
        wallet: result.wallet,
        transfer: result.transfer,
        message,
      };
    },
  );
};

export default walletRoutes;
