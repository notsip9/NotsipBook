/**
 * notsipbooks API.
 *
 * Rules enforced here:
 *   - No endpoint mints money for a user's own claim. Earning is issued by the
 *     module that owns the work (verification, moderation, answers, services) via
 *     `issueEarningForWork`, so every notsipbook has a work reference.
 *   - Purchases require a cash reference and an operations permission.
 *   - Redemption pays whole francs only.
 *   - Balances are bucket-derived (earned vs purchased); transfers are free
 *     and bucket-preserving through the unified ledger.
 *   - The treasury report and daily Merkle anchors are public: anyone can check
 *     that we are solvent and that history was not rewritten.
 */

import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";

import { forbidden, badRequest } from "../../lib/errors";
import { writeAuditLogSafe } from "../../lib/audit-log";
import {
  operationsPermissions,
  userHasOperationsPermission,
  type OperationsPermission,
} from "../../lib/operations-permissions";
import { formatNb, NB_MINOR_PER_UNIT } from "../../../../wallet-service/src/lib/nb-monetary";
import {
  earnedIssuedToUserToday,
  ensureMonetaryConfig,
  fundRevenueReserve,
  getWalletOverview,
  issueEarningForWork,
  listRedemptions,
  listWalletActivity,
  lockActivationStake,
  monetaryReport,
  processRedemptionRequest,
  purchaseNotsipbooks,
  redeemNotsipbooks,
  releaseActivationStake,
  slashActivationStake,
} from "../../../../wallet-service/src/lib/nb-treasury";
import {
  getAnchorManifestByDate,
  getEarningInclusionProof,
  listAnchorManifests,
  runDailyAnchor,
} from "../../../../wallet-service/src/lib/nb-anchors";
import { deleteWalletContact, listWalletContacts, upsertWalletContact } from "../../../../wallet-service/src/lib/wallet-contacts";
import { sendP2PTransfer } from "../../../../wallet-service/src/lib/wallet-ledger";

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

const redeemSchema = z.object({
  amount: amountMinorSchema,
  payoutMethod: z.string().trim().max(40).optional(),
  payoutDestination: z.string().trim().max(120).optional(),
  note: z.string().trim().max(280).optional(),
});

const purchaseSchema = z.object({
  amountRwf: z.number().int().positive().max(50_000_000),
  externalReference: z.string().min(3).max(120),
});

const stakeSchema = z.object({ amount: amountMinorSchema.optional() });

const contactSchema = z.object({
  label: z.string().trim().min(1).max(60),
  address: z.string().trim().min(3).max(80),
  note: z.string().trim().max(300).optional().nullable(),
});

const sendSchema = z.object({
  recipient: z.string().trim().min(3).max(80).optional(),
  address: z.string().trim().min(3).max(80).optional(),
  handle: z.string().trim().min(3).max(80).optional(),
  amount: z.union([z.string(), z.number()]),
  pin: z.string().trim().regex(/^\d{6}$/, "Transfer PIN must be exactly 6 digits."),
  note: z.string().trim().max(280).optional().nullable(),
  clientRequestId: z.string().trim().min(8).max(120).optional(),
});

const redemptionStatusSchema = z.enum(["QUEUED", "PENDING_PAYOUT", "PAID", "REJECTED"]);

const processRedemptionSchema = z.object({
  action: z.enum(["APPROVE", "MARK_PAID", "REJECT"]),
  externalReference: z.string().trim().min(3).max(120).optional(),
  note: z.string().trim().max(300).optional(),
});

const reserveSchema = z.object({
  amountRwf: amountMinorSchema,
  reference: z.string().trim().min(3).max(120),
  note: z.string().trim().max(200).optional(),
});

const earnRateLimit = { max: 30, timeWindow: "1 minute" } as const;
const sendRateLimit = { max: 20, timeWindow: "1 minute" } as const;
const opsRateLimit = { max: 40, timeWindow: "1 minute" } as const;

function readHeaderValue(request: FastifyRequest, name: string) {
  const raw = request.headers[name.toLowerCase()];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim().slice(0, 120);
  return trimmed.length >= 8 ? trimmed : undefined;
}

async function hasAnyPermission(
  prisma: Parameters<typeof userHasOperationsPermission>[0],
  userId: string,
  permissions: readonly OperationsPermission[],
) {
  for (const permission of permissions) {
    if (await userHasOperationsPermission(prisma, userId, permission)) {
      return true;
    }
  }
  return false;
}

const nbRoutes: FastifyPluginAsync = async (fastify) => {
  /** Public solvency and monetary policy. Transparency is a feature here. */
  fastify.get("/nb/report", async () => {
    const report = await monetaryReport(fastify.prisma);
    return { money: report };
  });

  /** Public: recent daily Merkle anchor manifests (no receipts). */
  fastify.get("/nb/anchors", async (request) => {
    const query = z
      .object({ limit: z.coerce.number().int().min(1).max(120).optional() })
      .parse(request.query ?? {});
    const anchors = await listAnchorManifests(fastify.prisma, query.limit ?? 30);
    return { anchors };
  });

  /** Public: one day's manifest plus its OpenTimestamps receipt, if stamped. */
  fastify.get("/nb/anchors/:date", async (request) => {
    const params = z.object({ date: z.string().trim().min(8).max(10) }).parse(request.params);
    const anchor = await getAnchorManifestByDate(fastify.prisma, params.date);
    return { anchor };
  });

  /** Public: Merkle inclusion proof for a granted earning event. */
  fastify.get("/nb/proof/:eventId", async (request) => {
    const params = z.object({ eventId: z.string().uuid() }).parse(request.params);
    const proof = await getEarningInclusionProof(fastify.prisma, params.eventId);
    return { proof };
  });

  fastify.get("/nb/wallet", { preHandler: fastify.authenticate }, async (request) => {
    return getWalletOverview(fastify.prisma, request.authUser!.sub);
  });

  fastify.get("/nb/activity", { preHandler: fastify.authenticate }, async (request) => {
    const query = z
      .object({ limit: z.coerce.number().int().min(1).max(100).optional() })
      .parse(request.query ?? {});
    const items = await listWalletActivity(fastify.prisma, request.authUser!.sub, query.limit ?? 30);
    return { items };
  });

  fastify.get("/nb/balance", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const overview = await getWalletOverview(fastify.prisma, userId);
    const config = await ensureMonetaryConfig(fastify.prisma);
    const issuedToday = await earnedIssuedToUserToday(fastify.prisma, userId);
    const remainingToday = config.policy.perUserDailyCap - issuedToday;

    return {
      balance: {
        total: overview.wallet.balanceNotsip,
        earned: overview.wallet.earnedNotsip,
        purchased: overview.wallet.purchasedNotsip,
        staked: overview.wallet.stakedNotsip,
        peg: { currency: "RWF", rwfPerNotsipbook: 1 },
      },
      earning: {
        issuedToday: formatNb(issuedToday),
        remainingToday: formatNb(remainingToday > 0n ? remainingToday : 0n),
        perUserDailyCap: formatNb(config.policy.perUserDailyCap),
      },
    };
  });

  /* ------------------------------------------------------------------------ */
  /* Address book                                                              */
  /* ------------------------------------------------------------------------ */

  fastify.get("/nb/contacts", { preHandler: fastify.authenticate }, async (request) => {
    const contacts = await listWalletContacts(fastify.prisma, request.authUser!.sub);
    return { contacts };
  });

  fastify.post("/nb/contacts", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const body = contactSchema.parse(request.body);
    const owner = await fastify.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    const contact = await upsertWalletContact(fastify.prisma, {
      ownerId: userId,
      ownerUsername: owner?.username ?? null,
      label: body.label,
      address: body.address,
      note: body.note ?? null,
    });
    return { contact };
  });

  fastify.delete("/nb/contacts/:id", { preHandler: fastify.authenticate }, async (request) => {
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    return deleteWalletContact(fastify.prisma, {
      ownerId: request.authUser!.sub,
      contactId: params.id,
    });
  });

  /* ------------------------------------------------------------------------ */
  /* P2P send                                                                  */
  /* ------------------------------------------------------------------------ */

  /** Bucket-preserving peer send by username or `user@notsip.book`; sender pays the published fixed fee on top. */
  fastify.post(
    "/nb/send",
    { preHandler: fastify.authenticate, config: { rateLimit: sendRateLimit } },
    async (request) => {
      const body = sendSchema.parse(request.body);
      const recipient = body.recipient ?? body.handle ?? body.address;
      if (!recipient) {
        throw badRequest("Enter a recipient username or handle.");
      }
      const clientRequestId =
        readHeaderValue(request, "idempotency-key") ?? body.clientRequestId ?? null;

      const result = await sendP2PTransfer(fastify.prisma, {
        senderId: request.authUser!.sub,
        recipient,
        amount: body.amount,
        pin: body.pin,
        note: body.note ?? null,
        clientRequestId,
      });
      return result;
    },
  );

  /* ------------------------------------------------------------------------ */
  /* Purchases, redemptions, earning                                           */
  /* ------------------------------------------------------------------------ */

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
        payoutMethod: body.payoutMethod ?? null,
        payoutDestination: body.payoutDestination ?? null,
        note: body.note ?? null,
      });

      return {
        redemption: {
          ...result,
          redeemedMinor: result.redeemedMinor.toString(),
          feeMinor: result.feeMinor.toString(),
        },
        note: result.queued
          ? "Your payout is queued because the backing reserve is temporarily short. Your balance and the peg are unchanged."
          : "Redemption accepted. Francs are paid out net of the redemption fee. An operator marks it paid once the transfer is sent.",
      };
    },
  );

  /** A user's own redemption requests, with optional status filter. */
  fastify.get("/nb/redemptions", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const query = z
      .object({
        scope: z.enum(["mine", "all"]).optional(),
        status: redemptionStatusSchema.optional(),
        limit: z.coerce.number().int().min(1).max(100).optional(),
      })
      .parse(request.query ?? {});

    if (query.scope === "all") {
      const allowed = await hasAnyPermission(fastify.prisma, userId, [
        operationsPermissions.walletView,
        operationsPermissions.walletCashOut,
        operationsPermissions.platformManage,
      ]);
      if (!allowed) {
        throw forbidden("Only wallet operations staff can view all redemption requests.");
      }
      const redemptions = await listRedemptions(fastify.prisma, {
        status: query.status,
        limit: query.limit ?? 50,
      });
      return { redemptions };
    }

    const redemptions = await listRedemptions(fastify.prisma, {
      userId,
      status: query.status,
      limit: query.limit ?? 20,
    });
    return { redemptions };
  });

  /** Operations: approve queued redemptions, mark payouts paid, or reject. */
  fastify.post(
    "/nb/redemptions/:id/process",
    { preHandler: fastify.authenticate, config: { rateLimit: opsRateLimit } },
    async (request) => {
      const callerId = request.authUser!.sub;
      const allowed = await hasAnyPermission(fastify.prisma, callerId, [
        operationsPermissions.walletCashOut,
        operationsPermissions.platformManage,
      ]);
      if (!allowed) {
        throw forbidden("Only wallet operations staff can process redemptions.");
      }
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = processRedemptionSchema.parse(request.body);
      const redemption = await processRedemptionRequest(fastify.prisma, {
        requestId: params.id,
        action: body.action,
        processedById: callerId,
        externalReference: body.externalReference ?? null,
        note: body.note ?? null,
      });
      return { redemption };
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

  /** Operations: burn the stake of a proven-fraud account. */
  fastify.post(
    "/nb/stake/slash",
    { preHandler: fastify.authenticate, config: { rateLimit: opsRateLimit } },
    async (request) => {
      const callerId = request.authUser!.sub;
      const allowed = await hasAnyPermission(fastify.prisma, callerId, [
        operationsPermissions.platformManage,
        operationsPermissions.moderationManage,
      ]);
      if (!allowed) {
        throw forbidden("Only platform administrators can slash a stake.");
      }
      const body = z
        .object({
          userId: z.string().uuid(),
          reason: z.string().trim().min(5).max(300),
        })
        .parse(request.body);
      const stake = await slashActivationStake(fastify.prisma, {
        userId: body.userId,
        reason: body.reason,
        slashedById: callerId,
      });
      return { stake };
    },
  );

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

  /** Anchor a day of the ledger and stamp its Merkle root with OpenTimestamps. */
  fastify.post(
    "/nb/anchor",
    { preHandler: fastify.authenticate, config: { rateLimit: opsRateLimit } },
    async (request) => {
      const allowed = await hasAnyPermission(fastify.prisma, request.authUser!.sub, [
        operationsPermissions.platformManage,
        operationsPermissions.walletCashOut,
      ]);
      if (!allowed) {
        throw forbidden("Only platform administrators can anchor the ledger.");
      }

      const body = z.object({ date: z.coerce.date().optional() }).parse(request.body ?? {});
      const day = body.date ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
      const anchor = await runDailyAnchor(fastify.prisma, day);

      writeAuditLogSafe(fastify, {
        actorId: request.authUser!.sub,
        action: "nb.anchor.stamped",
        entityType: "nb_anchor_manifest",
        entityId: anchor.id,
        metadata: {
          date: anchor.date,
          status: anchor.status,
          root: anchor.root,
          entryCount: anchor.entryCount,
          proofAvailable: anchor.proofAvailable,
        },
      });

      return { anchor };
    },
  );

  /** Operations: move realized revenue into the redemption reserve. */
  fastify.post(
    "/nb/reserve",
    { preHandler: fastify.authenticate, config: { rateLimit: opsRateLimit } },
    async (request) => {
      const callerId = request.authUser!.sub;
      const allowed = await userHasOperationsPermission(
        fastify.prisma,
        callerId,
        operationsPermissions.platformManage,
      );
      if (!allowed) {
        throw forbidden("Only platform administrators can move money into the reserve.");
      }

      const body = reserveSchema.parse(request.body);
      const result = await fundRevenueReserve(fastify.prisma, {
        amountMinor: body.amountRwf,
        reference: body.reference,
        metadata: {
          note: body.note ?? null,
          recordedBy: callerId,
        },
      });

      writeAuditLogSafe(fastify, {
        actorId: callerId,
        action: "nb.reserve.funded",
        entityType: "nb_treasury",
        metadata: {
          reference: body.reference,
          amountMinor: body.amountRwf.toString(),
          duplicate: result.duplicate,
          note: body.note ?? null,
        },
      });

      return {
        reserve: {
          ...result,
          addedMinor: result.addedMinor.toString(),
        },
      };
    },
  );
};

export default nbRoutes;
