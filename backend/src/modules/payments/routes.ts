import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { Prisma, type MobileMoneyTransaction } from "@prisma/client";
import { z } from "zod";
import { env } from "../../lib/env";
import { badRequest, forbidden, notFound, serviceUnavailable } from "../../lib/errors";
import {
  momoProvider,
  normalizeMsisdn,
  verifyCallbackSignature,
} from "../../lib/momo/adapter";
import { creditWalletForMobileMoney } from "../../lib/wallet-client";

const paymentAttemptRateLimit = {
  max: 10,
  timeWindow: "1 minute",
} as const;

const callbackRateLimit = {
  max: 120,
  timeWindow: "1 minute",
} as const;

const createDepositSchema = z.object({
  amount: z.union([z.string(), z.number()]),
  currency: z.string().min(3).max(3).optional(),
  payerMsisdn: z.string().min(7).max(24),
  payerMessage: z.string().max(80).optional(),
  payeeNote: z.string().max(80).optional(),
});

const paymentParamsSchema = z.object({
  id: z.string().uuid(),
});

const callbackParamsSchema = z.object({
  referenceId: z.string().uuid(),
  signature: z.string().min(16).max(128),
});

function parseAmount(rawAmount: unknown) {
  try {
    const amount = new Prisma.Decimal(String(rawAmount));
    if (!amount.isFinite() || amount.lt("0.01") || amount.gt("5000000")) {
      throw new Error("invalid");
    }

    return amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  } catch {
    throw badRequest("Enter a valid deposit amount greater than zero.");
  }
}

function serializePayment(payment: MobileMoneyTransaction) {
  return {
    id: payment.id,
    referenceId: payment.referenceId,
    externalId: payment.externalId,
    provider: payment.provider,
    amount: payment.amount.toFixed(2),
    currency: payment.currency,
    payerMsisdn: payment.payerMsisdn,
    status: payment.status,
    providerStatus: payment.providerStatus,
    failureReason: payment.failureReason,
    callbackReceivedAt: payment.callbackReceivedAt,
    walletCreditedAt: payment.walletCreditedAt,
    completedAt: payment.completedAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

function isCallbackIpAllowed(ip: string | undefined) {
  if (env.MTN_CALLBACK_IP_ALLOWLIST.length === 0) {
    return true;
  }

  const normalizedIp = String(ip ?? "").replace(/^::ffff:/, "");
  return env.MTN_CALLBACK_IP_ALLOWLIST.includes(normalizedIp);
}

export async function refreshMomoTransaction(
  prisma: import("@prisma/client").PrismaClient,
  referenceId: string,
) {
  const payment = await prisma.mobileMoneyTransaction.findUnique({
    where: { referenceId },
  });

  if (!payment) {
    throw notFound("Mobile money transaction not found.");
  }

  if (payment.status === "SUCCESSFUL" && payment.walletCreditedAt) {
    return serializePayment(payment);
  }

  const providerState = await momoProvider.getTransactionStatus(referenceId);

  if (providerState.status === "SUCCESSFUL") {
    const credit = await creditWalletForMobileMoney({
      userId: payment.userId,
      amountNotsip: payment.amount.toFixed(2),
      reference: payment.referenceId,
      provider: payment.provider,
      metadata: {
        currency: payment.currency,
        providerStatus: providerState.providerStatus,
      },
    });

    const updated = await prisma.mobileMoneyTransaction.update({
      where: { id: payment.id },
      data: {
        status: "SUCCESSFUL",
        providerStatus: providerState.providerStatus,
        failureReason: null,
        providerPayload: providerState.raw as Prisma.InputJsonValue,
        completedAt: payment.completedAt ?? new Date(),
        walletCreditedAt: payment.walletCreditedAt ?? new Date(),
      },
    });

    return {
      ...serializePayment(updated),
      wallet: credit.wallet,
      walletCreditApplied: credit.credited,
    };
  }

  if (providerState.status === "FAILED") {
    const updated = await prisma.mobileMoneyTransaction.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        providerStatus: providerState.providerStatus,
        failureReason: providerState.reason ?? "The mobile money payment failed.",
        providerPayload: providerState.raw as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });

    return serializePayment(updated);
  }

  const updated = await prisma.mobileMoneyTransaction.update({
    where: { id: payment.id },
    data: {
      providerStatus: providerState.providerStatus,
      providerPayload: providerState.raw as Prisma.InputJsonValue,
    },
  });

  return serializePayment(updated);
}

const paymentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/payments/momo/deposits",
    {
      preHandler: fastify.authenticate,
      config: { rateLimit: paymentAttemptRateLimit },
    },
    async (request, reply) => {
      if (!momoProvider.isConfigured()) {
        throw serviceUnavailable("Mobile money deposits are not available yet.");
      }

      const body = createDepositSchema.parse(request.body);
      const amount = parseAmount(body.amount);
      const currency = (body.currency ?? env.MTN_DEFAULT_CURRENCY).toUpperCase();
      const payerMsisdn = normalizeMsisdn(body.payerMsisdn);

      if (!payerMsisdn || payerMsisdn.length < 9 || payerMsisdn.length > 15) {
        throw badRequest("Enter a valid mobile money phone number.");
      }

      const idempotencyKeyHeader = request.headers["idempotency-key"];
      const idempotencyKey =
        typeof idempotencyKeyHeader === "string" && idempotencyKeyHeader.trim().length > 0
          ? idempotencyKeyHeader.trim().slice(0, 120)
          : null;

      if (idempotencyKey) {
        const existing = await fastify.prisma.mobileMoneyTransaction.findUnique({
          where: { idempotencyKey },
        });

        if (existing && existing.userId === request.authUser!.sub) {
          return reply.status(200).send({ payment: serializePayment(existing) });
        }
      }

      const referenceId = randomUUID();
      const externalId = randomUUID();

      const payment = await fastify.prisma.mobileMoneyTransaction.create({
        data: {
          userId: request.authUser!.sub,
          referenceId,
          externalId,
          idempotencyKey,
          amount,
          currency,
          payerMsisdn,
          status: "PENDING",
          provider: "MTN_MOMO",
        },
      });

      try {
        await momoProvider.requestToPay({
          referenceId,
          amount: amount.toFixed(2),
          currency,
          payerMsisdn,
          payerMessage: body.payerMessage,
          payeeNote: body.payeeNote,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "The mobile money provider rejected this deposit.";

        await fastify.prisma.mobileMoneyTransaction.update({
          where: { id: payment.id },
          data: {
            status: "FAILED",
            failureReason: message.slice(0, 500),
            completedAt: new Date(),
          },
        });

        throw error;
      }

      return reply.status(201).send({ payment: serializePayment(payment) });
    },
  );

  fastify.get(
    "/payments/momo/deposits/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = paymentParamsSchema.parse(request.params);
      const payment = await fastify.prisma.mobileMoneyTransaction.findFirst({
        where: {
          id: params.id,
          userId: request.authUser!.sub,
        },
      });

      if (!payment) {
        throw notFound("Mobile money transaction not found.");
      }

      return { payment: serializePayment(payment) };
    },
  );

  fastify.post(
    "/payments/momo/deposits/:id/refresh",
    {
      preHandler: fastify.authenticate,
      config: { rateLimit: paymentAttemptRateLimit },
    },
    async (request) => {
      const params = paymentParamsSchema.parse(request.params);
      const payment = await fastify.prisma.mobileMoneyTransaction.findFirst({
        where: {
          id: params.id,
          userId: request.authUser!.sub,
        },
      });

      if (!payment) {
        throw notFound("Mobile money transaction not found.");
      }

      return { payment: await refreshMomoTransaction(fastify.prisma, payment.referenceId) };
    },
  );

  fastify.post(
    "/payments/momo/callback/:referenceId/:signature",
    {
      config: { rateLimit: callbackRateLimit },
    },
    async (request, reply) => {
      if (!isCallbackIpAllowed(request.ip)) {
        throw forbidden("This callback source is not allowed.");
      }

      const params = callbackParamsSchema.parse(request.params);

      if (!verifyCallbackSignature(params.referenceId, params.signature)) {
        throw forbidden("Invalid callback signature.");
      }

      const payment = await fastify.prisma.mobileMoneyTransaction.findUnique({
        where: { referenceId: params.referenceId },
      });

      if (!payment) {
        throw notFound("Mobile money transaction not found.");
      }

      await fastify.prisma.mobileMoneyTransaction.update({
        where: { id: payment.id },
        data: { callbackReceivedAt: new Date() },
      });

      // Acknowledge immediately; MTN expects a prompt 200 and the provider status
      // endpoint remains the source of truth rather than the callback payload.
      reply.status(200).send({ received: true });

      void refreshMomoTransaction(fastify.prisma, params.referenceId).catch((error) => {
        request.log.warn({ err: error, referenceId: params.referenceId }, "momo callback refresh failed");
      });
    },
  );
};

export default paymentRoutes;
