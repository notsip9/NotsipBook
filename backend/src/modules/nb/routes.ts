/**
 * notsipbooks API.
 *
 * Rules enforced here:
 *   - No endpoint mints money for a user's own claim. Earning is issued by the
 *     module that owns the work (verification, answers, services) via
 *     `issueEarningForWork`, so every notsipbook has a work reference.
 *   - Purchases require a cash reference and an operations permission.
 *   - Redemption pays whole francs only.
 *   - The treasury report is public: anyone can check that we are solvent.
 */

import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { badRequest, forbidden } from "../../lib/errors";
import { operationsPermissions, userHasOperationsPermission } from "../../lib/operations-permissions";
import { formatNb, NB_MINOR_PER_UNIT } from "../../../../wallet-service/src/lib/nb-monetary";
import {
  anchorDay,
  bucketBalance,
  earnedIssuedToUserToday,
  ensureMonetaryConfig,
  issueEarningForWork,
  lockActivationStake,
  monetaryReport,
  notsipToMinor,
  purchaseNotsipbooks,
  redeemNotsipbooks,
  releaseActivationStake,
} from "../../../../wallet-service/src/lib/nb-treasury";

const amountMinorSchema = z.preprocess(
  (value) => (typeof value === "number" ? value.toString() : value),
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Amount must be a positive decimal with at most 2 places.")
    .transform((text) => {
      const [whole, fraction = ""] = text.split(".");
      return BigInt(whole) * NB_MINOR_PER_UNIT + BigInt((fraction + "00").slice(0, 2));
    })
    .refine((value) => value > 0n, { message: "Amount must be greater than zero." }),
);

const redeemSchema = z.object({ amount: amountMinorSchema });

const purchaseSchema = z.object({
  amountRwf: z.number().int().positive().max(50_000_000),
  externalReference: z.string().min(3).max(120),
});

const stakeSchema = z.object({ amount: amountMinorSchema.optional() });

const earnRateLimit = { max: 30, timeWindow: "1 minute" } as const;

const nbRoutes: FastifyPluginAsync = async (fastify) => {
  /** Public solvency and monetary policy. Transparency is a feature here. */
  fastify.get("/nb/report", async () => {
    const report = await monetaryReport(fastify.prisma);
    return { money: report };
  });

  fastify.get("/nb/balance", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const [config, wallet, issuedToday, stake] = await Promise.all([
      ensureMonetaryConfig(fastify.prisma),
      fastify.prisma.walletAccount.findUnique({ where: { userId }, select: { id: true, balanceNotsip: true } }),
      earnedIssuedToUserToday(fastify.prisma, userId),
      fastify.prisma.stakeAccount.findUnique({ where: { userId } }),
    ]);

    const earned = wallet ? await bucketBalance(fastify.prisma, wallet.id, ["NB_EARN"]) : 0n;
    const purchased = wallet ? await bucketBalance(fastify.prisma, wallet.id, ["NB_PURCHASE"]) : 0n;
    const total = wallet ? notsipToMinor(wallet.balanceNotsip) : 0n;
    const remainingToday = config.policy.perUserDailyCap - issuedToday;

    return {
      balance: {
        total: formatNb(total),
        earned: formatNb(earned),
        purchased: formatNb(purchased),
        staked: formatNb(stake?.balanceMinor ?? 0n),
        peg: { currency: "RWF", rwfPerNotsipbook: 1 },
      },
      earning: {
        issuedToday: formatNb(issuedToday),
        remainingToday: formatNb(remainingToday > 0n ? remainingToday : 0n),
        perUserDailyCap: formatNb(config.policy.perUserDailyCap),
      },
    };
  });

  /** Redeem for francs. Always whole francs out, and always against backing. */
  fastify.post(
    "/nb/redeem",
    {
      preHandler: fastify.authenticate,
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request) => {
      const body = redeemSchema.parse(request.body);
      const result = await redeemNotsipbooks(fastify.prisma, {
        userId: request.authUser!.sub,
        amountMinor: body.amount,
      });

      return {
        redemption: {
          ...result,
          redeemedMinor: result.redeemedMinor.toString(),
          feeMinor: result.feeMinor.toString(),
        },
        note: result.queued
          ? "Your payout is queued because the backing reserve is temporarily short. Your balance and the peg are unchanged."
          : "Redemption accepted. Francs are paid out net of the redemption fee.",
      };
    },
  );

  /** Record a cash purchase of notsipbooks. Agent or staff only. */
  fastify.post("/nb/purchase", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const allowed =
      (await userHasOperationsPermission(fastify.prisma, userId, operationsPermissions.walletCashIn)) ||
      (await userHasOperationsPermission(fastify.prisma, userId, operationsPermissions.agentsManage));
    if (!allowed) {
      throw forbidden("Only an agent or operations staff can record a cash purchase.");
    }

    const body = purchaseSchema.parse(request.body);
    const targetUserId = (request.body as { userId?: string })?.userId ?? userId;
    if (targetUserId !== userId && !(await userHasOperationsPermission(fastify.prisma, userId, operationsPermissions.agentsManage))) {
      throw forbidden("You can only record purchases into your own wallet.");
    }

    const result = await purchaseNotsipbooks(fastify.prisma, {
      userId: targetUserId,
      amountRwf: BigInt(body.amountRwf),
      externalReference: body.externalReference,
    });

    return { purchase: { ...result, purchasedMinor: result.purchasedMinor.toString() } };
  });

  /** Lock the activation stake from earned notsipbooks. */
  fastify.post("/nb/stake", { preHandler: fastify.authenticate }, async (request) => {
    const body = stakeSchema.parse(request.body ?? {});
    const result = await lockActivationStake(fastify.prisma, {
      userId: request.authUser!.sub,
      amountMinor: body.amount,
    });
    return { stake: result };
  });

  fastify.post("/nb/stake/release", { preHandler: fastify.authenticate }, async (request) => {
    const result = await releaseActivationStake(fastify.prisma, { userId: request.authUser!.sub });
    return { stake: result };
  });

  /**
   * Internal earning hook. It is not a public mint: the caller must be staff
   * with verification or moderation rights, and the work reference is required.
   */
  fastify.post(
    "/nb/earn",
    { preHandler: fastify.authenticate, config: { rateLimit: earnRateLimit } },
    async (request) => {
      const callerId = request.authUser!.sub;
      const allowed =
        (await userHasOperationsPermission(fastify.prisma, callerId, operationsPermissions.verificationReview)) ||
        (await userHasOperationsPermission(fastify.prisma, callerId, operationsPermissions.moderationManage));
      if (!allowed) {
        throw forbidden("Not everyone can issue notsipbooks. Work is verified by staff first.");
      }

      const body = z
        .object({
          userId: z.string().uuid(),
          source: z.enum([
            "EARN_VERIFICATION",
            "EARN_MODERATION",
            "EARN_REFERRAL",
            "EARN_ANSWER",
            "EARN_SERVICE",
            "EARN_CONTENT",
          ]),
          workRef: z.string().min(3).max(120),
        })
        .parse(request.body);

      const result = await issueEarningForWork(fastify.prisma, {
        userId: body.userId,
        source: body.source,
        workRef: body.workRef,
        metadata: { issuedBy: callerId },
      });

      return { earning: { ...result, grantedMinor: result.grantedMinor.toString() } };
    },
  );

  /** Anchor a day of the ledger. Safe to call repeatedly; idempotent per day. */
  fastify.post("/nb/anchor", { preHandler: fastify.authenticate }, async (request) => {
    const allowed = await userHasOperationsPermission(
      fastify.prisma,
      request.authUser!.sub,
      operationsPermissions.platformManage,
    );
    if (!allowed) {
      throw forbidden("Only platform administrators can anchor the ledger.");
    }

    const body = z.object({ date: z.coerce.date().optional() }).parse(request.body ?? {});
    const day = body.date ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
    const manifest = await anchorDay(fastify.prisma, day);

    return { anchor: { ...manifest, date: day.toISOString().slice(0, 10) } };
  });

  /** Operations: move realized revenue into the redemption reserve. */
  fastify.post("/nb/reserve", { preHandler: fastify.authenticate }, async (request) => {
    const allowed = await userHasOperationsPermission(
      fastify.prisma,
      request.authUser!.sub,
      operationsPermissions.platformManage,
    );
    if (!allowed) {
      throw forbidden("Only platform administrators can move money into the reserve.");
    }
    throw badRequest(
      "Reserve funding is a finance operation and is not exposed over the API yet. It will be run from the operations console with dual approval.",
    );
  });
};

export default nbRoutes;
