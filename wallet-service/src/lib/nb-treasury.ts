/**
 * Persistence layer for notsipbooks.
 *
 * All money rules live in `nb-monetary.ts` (pure). This file only:
 *   - loads the treasury and policy into that model,
 *   - runs one serializable transaction per money movement,
 *   - writes the user-facing ledger entry and the earning event together,
 *   - keeps the treasury's liability counters in step with reality.
 *
 * Invariant: `NbTreasury` counters are derived from the ledger, never an
 * independent source of truth. If they ever disagree, the ledger wins and the
 * treasury is rebuilt.
 */

import { Prisma, type PrismaClient } from "@prisma/client";
import { badRequest, conflict, forbidden, notFound } from "../../../backend/src/lib/errors";
import { writeAuditLog } from "../../../backend/src/lib/audit-log";
import { randomUUID } from "node:crypto";

import {
  EARN_RULES,
  MonetaryError,
  NB_MINOR_PER_UNIT,
  anchorManifest,
  decideIssuance,
  earningEventLeaf,
  formatNb,
  issuePurchasedMinor,
  lockStake,
  merkleProof,
  planBucketDebit,
  redeem,
  redemptionFeeMinor,
  releaseStake,
  slashStake,
  solvency,
  stressScenarios,
  type LedgerEvent,
  type MonetaryPolicy,
  type MonetaryState,
  type NbBucket,
  type NbSource,
} from "./nb-monetary";
import {
  FEE_ALLOCATION_BPS,
  TRANSFER_FEE_TIERS,
  applyTransferFeeToState,
  quoteTransferFee,
  splitFeeAllocation,
  planTransferDebits,
} from "./nb-fees";
import {
  MINING_RULES,
  miningBaseRewardMinor,
  miningDayIndex,
  miningRewardMinor,
} from "./nb-mining";

type PrismaLike = PrismaClient | Prisma.TransactionClient;

const GENESIS_POOL_MINOR = 250_000n * NB_MINOR_PER_UNIT;
const TREASURY_SCOPE = "GLOBAL";
const POLICY_LABEL = "PILOT";

export interface MonetaryConfig {
  treasuryId: string;
  state: MonetaryState;
  policy: MonetaryPolicy;
  version: number;
  genesisRemainingMinor: bigint;
  createdAt: Date;
}

function toState(treasury: {
  trailing30dRevenueMinor: bigint;
  floatMinor: bigint;
  revenueReserveMinor: bigint;
  purchasedOutstandingMinor: bigint;
  earnedOutstandingMinor: bigint;
  stakedMinor: bigint;
  totalIssuedEarnedMinor: bigint;
  totalRedeemedMinor: bigint;
  totalFeesBurnedMinor: bigint;
}): MonetaryState {
  return {
    trailing30dRevenue: treasury.trailing30dRevenueMinor,
    float: treasury.floatMinor,
    revenueReserve: treasury.revenueReserveMinor,
    purchasedOutstanding: treasury.purchasedOutstandingMinor,
    earnedOutstanding: treasury.earnedOutstandingMinor,
    staked: treasury.stakedMinor,
    totalIssuedEarned: treasury.totalIssuedEarnedMinor,
    totalRedeemed: treasury.totalRedeemedMinor,
    totalFeesBurned: treasury.totalFeesBurnedMinor,
  };
}

function toPolicy(policy: {
  coverageMonths: Prisma.Decimal;
  dailyIssuanceCapMinor: bigint;
  perUserDailyCapMinor: bigint;
  minStakeMinor: bigint;
  platformFeeBps: number;
  redemptionFeeBps: number;
}): MonetaryPolicy {
  return {
    currency: "RWF",
    peg: 1,
    coverageMonths: Number(policy.coverageMonths),
    dailyIssuanceCap: policy.dailyIssuanceCapMinor,
    perUserDailyCap: policy.perUserDailyCapMinor,
    minStake: policy.minStakeMinor,
    platformFeeBps: policy.platformFeeBps,
    redemptionFeeBps: policy.redemptionFeeBps,
  };
}

/**
 * Create the singleton treasury and pilot policy if they are missing. Safe to
 * call on every request: it is one upsert and it is idempotent.
 */
export async function ensureMonetaryConfig(prisma: PrismaLike): Promise<MonetaryConfig> {
  let treasury = await prisma.nbTreasury.findUnique({ where: { scope: TREASURY_SCOPE } });
  if (!treasury) {
    treasury = await prisma.nbTreasury.create({
      data: { scope: TREASURY_SCOPE, currency: "RWF" },
    });
  }

  let policy = await prisma.nbIssuancePolicy.findUnique({ where: { label: POLICY_LABEL } });
  if (!policy) {
    policy = await prisma.nbIssuancePolicy.create({
      data: {
        label: POLICY_LABEL,
        genesisPoolMinor: GENESIS_POOL_MINOR,
        genesisRemainingMinor: GENESIS_POOL_MINOR,
      },
    });
  }

  return {
    treasuryId: treasury.id,
    state: toState(treasury),
    policy: toPolicy(policy),
    version: treasury.version,
    genesisRemainingMinor: policy.genesisRemainingMinor,
    createdAt: treasury.createdAt,
  };
}

/**
 * Persist a new treasury state. The version guard is what makes concurrent
 * issuance safe: a stale writer loses and retries instead of double-minting.
 */
async function persistState(
  tx: Prisma.TransactionClient,
  treasuryId: string,
  version: number,
  next: MonetaryState,
): Promise<void> {
  const updated = await tx.nbTreasury.updateMany({
    where: { id: treasuryId, version },
    data: {
      floatMinor: next.float,
      revenueReserveMinor: next.revenueReserve,
      purchasedOutstandingMinor: next.purchasedOutstanding,
      earnedOutstandingMinor: next.earnedOutstanding,
      stakedMinor: next.staked,
      totalIssuedEarnedMinor: next.totalIssuedEarned,
      totalRedeemedMinor: next.totalRedeemed,
      totalFeesBurnedMinor: next.totalFeesBurned,
      trailing30dRevenueMinor: next.trailing30dRevenue,
      version: version + 1,
    },
  });

  if (updated.count === 0) {
    throw new Error("TREASURY_CONTENTION");
  }
}

async function withTreasuryRetry<T>(prisma: PrismaClient, run: () => Promise<T>, attempts = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      if (!(error instanceof Error) || error.message !== "TREASURY_CONTENTION") {
        throw error;
      }
    }
  }
  throw lastError;
}

/** Sum of granted earned notsipbooks to a user since midnight UTC. */
export async function earnedIssuedToUserToday(prisma: PrismaLike, userId: string): Promise<bigint> {
  const since = startOfUtcDay(new Date());
  const rows = await prisma.nbEarningEvent.aggregate({
    where: { userId, issuedAt: { gte: since }, status: { in: ["GRANTED", "PARTIAL"] } },
    _sum: { amountGrantedMinor: true },
  });
  return rows._sum.amountGrantedMinor ?? 0n;
}

/** Sum of granted earned notsipbooks platform-wide since midnight UTC. */
export async function earnedIssuedToday(prisma: PrismaLike): Promise<bigint> {
  const since = startOfUtcDay(new Date());
  const rows = await prisma.nbEarningEvent.aggregate({
    where: { issuedAt: { gte: since }, status: { in: ["GRANTED", "PARTIAL"] } },
    _sum: { amountGrantedMinor: true },
  });
  return rows._sum.amountGrantedMinor ?? 0n;
}

export function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** The reward a given kind of work is worth, in minor units. */
export function rewardFor(source: Exclude<NbSource, "PURCHASE">): bigint {
  return EARN_RULES[source];
}

export interface IssuedEarning {
  grantedMinor: bigint;
  granted: string;
  status: "GRANTED" | "PARTIAL" | "REFUSED";
  reason?: string;
  balanceAfter: string;
  eventId: string;
  duplicate: boolean;
}

/**
 * Mint earned notsipbooks for a named piece of work.
 *
 * `workRef` identifies the work (a verification id, an accepted answer id, a
 * completed service id). `(user, source, workRef)` is unique, so replaying the
 * same work cannot mint twice even under concurrency.
 */
export async function issueEarningForWork(
  prisma: PrismaClient,
  input: {
    userId: string;
    source: Exclude<NbSource, "PURCHASE" | "GENESIS_GRANT">;
    workRef: string;
    amountMinor?: bigint;
    metadata?: Prisma.InputJsonValue;
  },
): Promise<IssuedEarning> {
  if (!input.workRef || input.workRef.length < 3) {
    throw badRequest("A work reference is required before any notsipbook can be minted.");
  }

  const requestedAmount = input.amountMinor ?? rewardFor(input.source);
  if (requestedAmount <= 0n) {
    throw badRequest("Reward amount must be positive.");
  }

  const existing = await prisma.nbEarningEvent.findUnique({
    where: {
      userId_source_workRef: {
        userId: input.userId,
        source: input.source,
        workRef: input.workRef,
      },
    },
  });
  if (existing) {
    const wallet = await prisma.walletAccount.findUnique({ where: { userId: input.userId } });
    return {
      grantedMinor: existing.amountGrantedMinor,
      granted: formatNb(existing.amountGrantedMinor),
      status: existing.status === "REFUSED" ? "REFUSED" : existing.status === "PARTIAL" ? "PARTIAL" : "GRANTED",
      reason: existing.refusReason ?? undefined,
      balanceAfter: formatNb(notsipToMinor(wallet?.balanceNotsip ?? new Prisma.Decimal(0))),
      eventId: existing.id,
      duplicate: true,
    };
  }

  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const issuedToUserToday = await earnedIssuedToUserToday(tx, input.userId);
        const issuedToday = await earnedIssuedToday(tx);
        const now = new Date();
        const dayIndex = miningDayIndex(config.createdAt, now);
        const miningCap = miningRewardMinor({
          dayIndex,
          poolRemainingMinor: config.genesisRemainingMinor,
        });
        const amount = requestedAmount < miningCap ? requestedAmount : miningCap;

        const decision =
          amount <= 0n
            ? { allowed: false as const, allowedAmount: 0n, reason: "ISSUANCE_CAP" as const }
            : decideIssuance(config.state, config.policy, {
                source: input.source,
                amount,
                issuedToUserToday,
                issuedToday,
              });
        const refusalReason = amount <= 0n ? "MINING_POOL_EMPTY" : decision.reason;

        const event = await tx.nbEarningEvent.create({
          data: {
            userId: input.userId,
            source: input.source,
            workRef: input.workRef,
            idempotencyKey: randomUUID(),
            amountRequestedMinor: requestedAmount,
            amountGrantedMinor: decision.allowedAmount,
            status: decision.allowed ? (decision.allowedAmount === amount ? "GRANTED" : "PARTIAL") : "REFUSED",
            refusReason: refusalReason,
            stateSnapshot: snapshot(config.state) as Prisma.InputJsonValue,
            issuedAt: decision.allowed ? now : null,
          },
        });

        if (!decision.allowed) {
          const wallet = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
          return {
            grantedMinor: 0n,
            granted: "0.00",
            status: "REFUSED" as const,
            reason: refusalReason,
            balanceAfter: formatNb(notsipToMinor(wallet?.balanceNotsip ?? new Prisma.Decimal(0))),
            eventId: event.id,
            duplicate: false,
          };
        }

        const nextState: MonetaryState = {
          ...config.state,
          earnedOutstanding: config.state.earnedOutstanding + decision.allowedAmount,
          totalIssuedEarned: config.state.totalIssuedEarned + decision.allowedAmount,
        };
        await persistState(tx, config.treasuryId, config.version, nextState);
        await tx.nbIssuancePolicy.update({
          where: { label: POLICY_LABEL },
          data: { genesisRemainingMinor: { decrement: decision.allowedAmount } },
        });

        const credit = await creditWallet(tx, {
          userId: input.userId,
          amountMinor: decision.allowedAmount,
          entryType: "NB_EARN",
          metadata: {
            source: input.source,
            workRef: input.workRef,
            eventId: event.id,
            miningDay: dayIndex,
            miningCapMinor: miningCap.toString(),
          },
        });

        return {
          grantedMinor: decision.allowedAmount,
          granted: formatNb(decision.allowedAmount),
          status: decision.allowedAmount === amount ? ("GRANTED" as const) : ("PARTIAL" as const),
          balanceAfter: formatNb(credit.balanceMinor),
          eventId: event.id,
          duplicate: false,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export interface WalletBuckets {
  earned: bigint;
  purchased: bigint;
  total: bigint;
  balanceNotsip: Prisma.Decimal;
}

async function ensureWallet(tx: Prisma.TransactionClient, userId: string) {
  return tx.walletAccount.upsert({
    where: { userId },
    update: {},
    create: { userId, balanceNotsip: new Prisma.Decimal(0) },
  });
}

/** Read a user's two spendable buckets and total wallet balance. */
export async function walletBuckets(
  prisma: PrismaLike,
  userId: string,
): Promise<WalletBuckets> {
  const account = await prisma.walletAccount.findUnique({ where: { userId } });
  if (!account) {
    return { earned: 0n, purchased: 0n, total: 0n, balanceNotsip: new Prisma.Decimal(0) };
  }
  const earned = await bucketBalance(prisma, account.id, ["NB_EARN"]);
  const purchased = await bucketBalance(prisma, account.id, ["NB_PURCHASE"]);
  return {
    earned,
    purchased,
    total: earned + purchased,
    balanceNotsip: account.balanceNotsip,
  };
}

async function creditBucketEntry(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    bucket: NbBucket;
    amountMinor: bigint;
    metadata: Prisma.InputJsonValue;
    transferId?: string | null;
    operationId?: string | null;
  },
): Promise<{ walletAccountId: string; balanceMinor: bigint }> {
  const account = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
  if (!account) {
    throw notFound("Wallet not found.");
  }
  const delta = minorToDecimal(input.amountMinor);
  const updated = await tx.walletAccount.update({
    where: { id: account.id },
    data: { balanceNotsip: { increment: delta } },
  });
  await tx.walletLedgerEntry.create({
    data: {
      walletAccountId: account.id,
      transferId: input.transferId ?? null,
      operationId: input.operationId ?? null,
      direction: "CREDIT",
      entryType: input.bucket === "EARNED" ? "NB_EARN" : "NB_PURCHASE",
      amountNotsip: delta,
      balanceAfter: updated.balanceNotsip,
      metadata: input.metadata,
    },
  });
  return { walletAccountId: account.id, balanceMinor: notsipToMinor(updated.balanceNotsip) };
}

async function debitBucketEntry(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    bucket: NbBucket;
    amountMinor: bigint;
    metadata: Prisma.InputJsonValue;
    transferId?: string | null;
    operationId?: string | null;
  },
): Promise<{ walletAccountId: string; balanceMinor: bigint }> {
  const account = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
  if (!account) {
    throw notFound("Wallet not found.");
  }
  const entryType = input.bucket === "EARNED" ? "NB_EARN" : "NB_PURCHASE";
  const available = await bucketBalance(tx, account.id, [entryType]);
  if (available < input.amountMinor) {
    throw forbidden("Insufficient notsipbook balance.");
  }
  const delta = minorToDecimal(input.amountMinor);
  const updated = await tx.walletAccount.updateMany({
    where: { id: account.id, balanceNotsip: { gte: delta } },
    data: { balanceNotsip: { decrement: delta } },
  });
  if (updated.count !== 1) {
    throw forbidden("Insufficient notsipbook balance.");
  }
  const fresh = await tx.walletAccount.findUniqueOrThrow({ where: { id: account.id } });
  await tx.walletLedgerEntry.create({
    data: {
      walletAccountId: account.id,
      transferId: input.transferId ?? null,
      operationId: input.operationId ?? null,
      direction: "DEBIT",
      entryType,
      amountNotsip: delta,
      balanceAfter: fresh.balanceNotsip,
      metadata: input.metadata,
    },
  });
  return { walletAccountId: account.id, balanceMinor: notsipToMinor(fresh.balanceNotsip) };
}

async function issuePurchasedInTx(
  tx: Prisma.TransactionClient,
  config: MonetaryConfig,
  input: {
    userId: string;
    amountMinor: bigint;
    metadata: Prisma.InputJsonValue;
    operationId?: string | null;
  },
): Promise<{ state: MonetaryState; balanceMinor: bigint }> {
  if (input.amountMinor <= 0n) {
    throw badRequest("Purchase amount must be positive.");
  }
  const { state } = issuePurchasedMinor(config.state, config.policy, input.amountMinor);
  await persistState(tx, config.treasuryId, config.version, state);
  const credit = await creditBucketEntry(tx, {
    userId: input.userId,
    bucket: "PURCHASED",
    amountMinor: input.amountMinor,
    metadata: input.metadata,
    operationId: input.operationId ?? null,
  });
  return { state, balanceMinor: credit.balanceMinor };
}

/**
 * Issue purchased NB for a cash operation whose cash reference/idempotency is
 * already owned by the caller (mobile money, agent cash-in, admin purchase).
 */
export async function issuePurchasedForOperation(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    amountMinor: bigint;
    operationId: string;
    metadata?: Prisma.InputJsonValue;
  },
): Promise<{ state: MonetaryState; balanceMinor: bigint }> {
  const config = await ensureMonetaryConfig(tx);
  const baseMetadata =
    input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata)
      ? (input.metadata as Record<string, unknown>)
      : {};
  return issuePurchasedInTx(tx, config, {
    userId: input.userId,
    amountMinor: input.amountMinor,
    operationId: input.operationId,
    metadata: { kind: "CASH_PURCHASE", ...baseMetadata } as Prisma.InputJsonValue,
  });
}

/**
 * Customer sells NB for cash at an agent. The customer's buckets are debited
 * earned-first then purchased; the matching backing bucket is reduced at the
 * 1:1 peg with no fee (the agent's cash payment is immediate). The agent's
 * float inventory is updated by the caller.
 */
export async function cashOutToAgentInTx(
  tx: Prisma.TransactionClient,
  input: { userId: string; amountMinor: bigint; operationId: string; allowFractional?: boolean },
): Promise<{ earnedMinor: bigint; purchasedMinor: bigint }> {
  const config = await ensureMonetaryConfig(tx);
  const account = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
  if (!account) {
    throw notFound("Wallet not found.");
  }
  if (
    input.amountMinor <= 0n ||
    (!input.allowFractional && input.amountMinor % NB_MINOR_PER_UNIT !== 0n)
  ) {
    throw badRequest("Agent cash-out must be a whole number of notsipbooks.");
  }
  const earned = await bucketBalance(tx, account.id, ["NB_EARN"]);
  const purchased = await bucketBalance(tx, account.id, ["NB_PURCHASE"]);
  let split;
  try {
    split = planBucketDebit(input.amountMinor, earned, purchased);
  } catch (error) {
    throw badRequest(error instanceof Error ? error.message : "Insufficient notsipbook balance.");
  }

  const zeroFeePolicy: MonetaryPolicy = { ...config.policy, redemptionFeeBps: 0 };
  let state = config.state;
  try {
    if (split.earned > 0n) {
      const result = redeem(state, zeroFeePolicy, split.earned, "EARNED", {
        allowFractional: input.allowFractional,
      });
      if (result.queued) {
        throw badRequest("Redemption backing is temporarily short. Use the wallet redemption queue instead.");
      }
      state = result.state;
    }
    if (split.purchased > 0n) {
      const result = redeem(state, zeroFeePolicy, split.purchased, "PURCHASED", {
        allowFractional: input.allowFractional,
      });
      if (result.queued) {
        throw badRequest("Redemption backing is temporarily short. Use the wallet redemption queue instead.");
      }
      state = result.state;
    }
  } catch (error) {
    if (error instanceof MonetaryError) {
      throw badRequest(error.message);
    }
    throw error;
  }

  await persistState(tx, config.treasuryId, config.version, state);
  if (split.earned > 0n) {
    await debitBucketEntry(tx, {
      userId: input.userId,
      bucket: "EARNED",
      amountMinor: split.earned,
      operationId: input.operationId,
      metadata: { kind: "AGENT_CASH_OUT", operationId: input.operationId },
    });
  }
  if (split.purchased > 0n) {
    await debitBucketEntry(tx, {
      userId: input.userId,
      bucket: "PURCHASED",
      amountMinor: split.purchased,
      operationId: input.operationId,
      metadata: { kind: "AGENT_CASH_OUT", operationId: input.operationId },
    });
  }
  return { earnedMinor: split.earned, purchasedMinor: split.purchased };
}

export interface PurchaseResult {
  purchasedMinor: bigint;
  purchased: string;
  balance: string;
  floatAfter: string;
  duplicate?: boolean;
  operationId?: string;
  reference?: string;
}

/**
 * Someone pays francs in. Cash and liability move together, 1:1. The cash
 * confirmation must already have happened (agent network, mobile money, bank
 * transfer); this records the purchase and its backing float in one ledger.
 */
export async function purchaseNotsipbooks(
  prisma: PrismaClient,
  input: {
    userId: string;
    amountRwf: bigint;
    externalReference: string;
    initiatedById?: string;
  },
): Promise<PurchaseResult> {
  if (input.amountRwf <= 0n) {
    throw badRequest("Purchase amount must be positive.");
  }
  const externalReference = input.externalReference.trim();
  if (!externalReference) {
    throw badRequest("A cash reference is required to issue purchased notsipbooks.");
  }
  const amountMinor = input.amountRwf * NB_MINOR_PER_UNIT;
  const initiatedById = input.initiatedById ?? input.userId;
  const clientRequestId = `nb-purchase:${externalReference}`;

  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const wallet = await ensureWallet(tx, input.userId);
        const existing = await tx.walletOperation.findUnique({
          where: { initiatedById_clientRequestId: { initiatedById, clientRequestId } },
        });
        if (existing) {
          const buckets = await walletBuckets(tx, input.userId);
          return {
            purchasedMinor: notsipToMinor(existing.amountNotsip),
            purchased: formatNb(notsipToMinor(existing.amountNotsip)),
            balance: formatNb(buckets.total),
            floatAfter: formatNb(config.state.float),
            duplicate: true,
            operationId: existing.id,
            reference: existing.reference,
          };
        }

        const operation = await tx.walletOperation.create({
          data: {
            reference: `NBP-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`,
            type: "CASH_IN",
            status: "COMPLETED",
            customerId: input.userId,
            customerWalletId: wallet.id,
            initiatedById,
            clientRequestId,
            amountNotsip: minorToDecimal(amountMinor),
            cashAmountRwf: new Prisma.Decimal(input.amountRwf.toString()),
            externalReference,
            note: "NotSipBooks cash purchase",
            metadata: { kind: "NB_PURCHASE", initiatedById },
          },
        });
        const issued = await issuePurchasedInTx(tx, config, {
          userId: input.userId,
          amountMinor,
          operationId: operation.id,
          metadata: { reference: operation.reference, externalReference, kind: "NB_PURCHASE" },
        });

        return {
          purchasedMinor: amountMinor,
          purchased: formatNb(amountMinor),
          balance: formatNb(issued.balanceMinor),
          floatAfter: formatNb(issued.state.float),
          duplicate: false,
          operationId: operation.id,
          reference: operation.reference,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

/**
 * Mobile-money / cash-in credit path. Idempotent on `(userId, reference)` and
 * always issues purchased NB against float instead of free-crediting a wallet.
 */
export async function creditPurchasedCash(
  prisma: PrismaClient,
  input: {
    userId: string;
    amountMinor: bigint;
    reference: string;
    provider: string;
    metadata?: Record<string, unknown>;
  },
): Promise<{
  credited: boolean;
  alreadyProcessed: boolean;
  operationId: string;
  balanceMinor: bigint;
  balanceNotsip: Prisma.Decimal;
}> {
  if (input.amountMinor <= 0n) {
    throw badRequest("Deposit amount must be positive.");
  }
  const reference = input.reference.trim();
  if (!reference) {
    throw badRequest("A deposit reference is required.");
  }
  const clientRequestId = `nb-cash:${reference}`;

  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const wallet = await ensureWallet(tx, input.userId);
        const existing = await tx.walletOperation.findFirst({
          where: {
            initiatedById: input.userId,
            clientRequestId: { in: [clientRequestId, reference] },
          },
        });
        if (existing) {
          const fresh = await tx.walletAccount.findUniqueOrThrow({ where: { id: wallet.id } });
          return {
            credited: false,
            alreadyProcessed: true,
            operationId: existing.id,
            balanceMinor: notsipToMinor(fresh.balanceNotsip),
            balanceNotsip: fresh.balanceNotsip,
          };
        }

        const operation = await tx.walletOperation.create({
          data: {
            reference: `MOMO-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`,
            type: "CASH_IN",
            status: "COMPLETED",
            customerId: input.userId,
            customerWalletId: wallet.id,
            initiatedById: input.userId,
            clientRequestId,
            amountNotsip: minorToDecimal(input.amountMinor),
            cashAmountRwf: minorToDecimal(input.amountMinor),
            externalReference: reference,
            note: "Mobile money deposit",
            metadata: {
              ...(input.metadata ?? {}),
              provider: input.provider,
              kind: "MOBILE_MONEY_DEPOSIT",
            },
          },
        });
        const issued = await issuePurchasedInTx(tx, config, {
          userId: input.userId,
          amountMinor: input.amountMinor,
          operationId: operation.id,
          metadata: { reference, provider: input.provider, kind: "MOBILE_MONEY_DEPOSIT" },
        });
        const fresh = await tx.walletAccount.findUniqueOrThrow({ where: { id: wallet.id } });
        return {
          credited: true,
          alreadyProcessed: false,
          operationId: operation.id,
          balanceMinor: issued.balanceMinor,
          balanceNotsip: fresh.balanceNotsip,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export type RedemptionStatus = "QUEUED" | "PENDING_PAYOUT" | "PAID" | "REJECTED";

/**
 * Record realized platform revenue exactly once (`source, reference`). This
 * only feeds trailing revenue (the earned-issuance cap); whether cash is set
 * aside as backing is tracked separately in `revenueReserve`.
 *
 * Callers that already persisted state in this transaction must call this
 * afterwards: it bumps `trailing30dRevenueMinor` directly so it never clobbers
 * the stored counters with a stale snapshot.
 */
async function recordRevenueInTx(
  tx: Prisma.TransactionClient,
  input: {
    source: string;
    amountMinor: bigint;
    reference: string;
    metadata?: Prisma.InputJsonValue;
  },
): Promise<void> {
  if (input.amountMinor <= 0n) return;
  const existing = await tx.nbRevenueEvent.findUnique({
    where: { source_reference: { source: input.source, reference: input.reference } },
    select: { id: true },
  });
  if (existing) return;

  await tx.nbRevenueEvent.create({
    data: {
      source: input.source,
      amountMinor: input.amountMinor,
      reference: input.reference,
      metadata: input.metadata ?? {},
    },
  });
  await tx.nbTreasury.updateMany({
    where: { scope: TREASURY_SCOPE },
    data: { trailing30dRevenueMinor: { increment: input.amountMinor } },
  });
}

export interface ReserveFundingResult {
  duplicate: boolean;
  addedMinor: bigint;
  added: string;
  revenueReserve: string;
  reference: string;
}

/**
 * Finance the revenue reserve with realized cash. Operations-only and
 * idempotent on `reference`: replaying the same bank/booking reference cannot
 * double-fund the reserve. This is a balance-sheet allocation, not revenue, so
 * the `RESERVE_FUNDING` event is excluded from trailing revenue.
 */
export async function fundRevenueReserve(
  prisma: PrismaClient,
  input: {
    amountMinor: bigint;
    reference: string;
    metadata?: Prisma.InputJsonValue;
  },
): Promise<ReserveFundingResult> {
  if (input.amountMinor <= 0n) {
    throw badRequest("Reserve funding amount must be positive.");
  }
  const reference = input.reference.trim();
  if (reference.length < 3) {
    throw badRequest("A reserve funding reference is required.");
  }

  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const existing = await tx.nbRevenueEvent.findUnique({
          where: { source_reference: { source: "RESERVE_FUNDING", reference } },
        });
        if (existing) {
          return {
            duplicate: true,
            addedMinor: 0n,
            added: "0.00",
            revenueReserve: formatNb(config.state.revenueReserve),
            reference,
          };
        }

        const nextState: MonetaryState = {
          ...config.state,
          revenueReserve: config.state.revenueReserve + input.amountMinor,
        };
        await persistState(tx, config.treasuryId, config.version, nextState);
        await tx.nbRevenueEvent.create({
          data: {
            source: "RESERVE_FUNDING",
            amountMinor: input.amountMinor,
            reference,
            metadata: input.metadata ?? {},
          },
        });

        return {
          duplicate: false,
          addedMinor: input.amountMinor,
          added: formatNb(input.amountMinor),
          revenueReserve: formatNb(nextState.revenueReserve),
          reference,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export interface RedemptionResultView {
  requestId: string;
  reference: string;
  status: RedemptionStatus;
  redeemedMinor: bigint;
  redeemed: string;
  feeMinor: bigint;
  fee: string;
  payoutRwf: string;
  balance: string;
  queued: boolean;
}

function redemptionReference() {
  return `NBR-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}

async function attemptRedemption(
  tx: Prisma.TransactionClient,
  config: MonetaryConfig,
  walletId: string,
  amountMinor: bigint,
): Promise<
  | { queued: true; split: { earned: bigint; purchased: bigint }; feeMinor: bigint; payoutMinor: bigint; balanceMinor: bigint }
  | { queued: false; split: { earned: bigint; purchased: bigint }; feeMinor: bigint; payoutMinor: bigint; balanceMinor: bigint; state: MonetaryState }
> {
  if (amountMinor <= 0n) {
    throw badRequest("Redemption amount must be positive.");
  }
  if (amountMinor % NB_MINOR_PER_UNIT !== 0n) {
    throw badRequest("Redemption must be in whole notsipbooks.");
  }
  const account = await tx.walletAccount.findUnique({ where: { id: walletId } });
  if (!account) {
    throw notFound("Wallet not found.");
  }
  const balanceMinor = notsipToMinor(account.balanceNotsip);
  if (amountMinor > balanceMinor) {
    throw badRequest("Redemption exceeds the available balance.");
  }
  const earned = await bucketBalance(tx, walletId, ["NB_EARN"]);
  const purchased = await bucketBalance(tx, walletId, ["NB_PURCHASE"]);
  let split: { earned: bigint; purchased: bigint };
  try {
    split = planBucketDebit(amountMinor, earned, purchased);
  } catch (error) {
    throw badRequest(
      "Your spendable bucket balances do not cover this redemption yet. Ask operations to reconcile the wallet.",
    );
  }
  const estimatedFee = redemptionFeeMinor(amountMinor, config.policy);
  const queuedView = {
    queued: true as const,
    split,
    feeMinor: estimatedFee,
    payoutMinor: amountMinor - estimatedFee,
    balanceMinor,
  };

  let state = config.state;
  let feeMinor = 0n;
  try {
    if (split.earned > 0n) {
      const result = redeem(state, config.policy, split.earned, "EARNED");
      if (result.queued) {
        return queuedView;
      }
      state = result.state;
      feeMinor += result.feeMinor ?? 0n;
    }
    if (split.purchased > 0n) {
      const result = redeem(state, config.policy, split.purchased, "PURCHASED");
      if (result.queued) {
        return queuedView;
      }
      state = result.state;
      feeMinor += result.feeMinor ?? 0n;
    }
  } catch (error) {
    if (error instanceof MonetaryError) {
      throw badRequest(error.message);
    }
    throw error;
  }

  return {
    queued: false,
    split,
    feeMinor,
    payoutMinor: amountMinor - feeMinor,
    balanceMinor,
    state,
  };
}

function serializeRedemption(request: {
  id: string;
  reference: string;
  status: RedemptionStatus;
  amountMinor: bigint;
  feeMinor: bigint;
  payoutRwf: bigint;
}) {
  return {
    id: request.id,
    reference: request.reference,
    status: request.status,
    amountMinor: request.amountMinor.toString(),
    amount: formatNb(request.amountMinor),
    feeMinor: request.feeMinor.toString(),
    fee: formatNb(request.feeMinor),
    payoutRwf: request.payoutRwf.toString(),
    payout: request.payoutRwf.toString(),
  };
}

/**
 * Redeem notsipbooks for francs. The request is durable:
 *   - if the backing bucket can cover the whole request, buckets are debited
 *     and the request becomes PENDING_PAYOUT (cash is sent by operations);
 *   - if backing is short, the request is QUEUED and nothing moves.
 * The fee is realized as revenue and retained in the revenue reserve.
 */
export async function redeemNotsipbooks(
  prisma: PrismaClient,
  input: {
    userId: string;
    amountMinor: bigint;
    payoutMethod?: string | null;
    payoutDestination?: string | null;
    note?: string | null;
  },
): Promise<RedemptionResultView> {
  if (input.amountMinor <= 0n) {
    throw badRequest("Redemption amount must be positive.");
  }

  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const account = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
        if (!account) {
          throw notFound("Wallet not found.");
        }
        const reference = redemptionReference();
        const attempt = await attemptRedemption(tx, config, account.id, input.amountMinor);
        const baseRequest = {
          reference,
          userId: input.userId,
          walletAccountId: account.id,
          amountMinor: input.amountMinor,
          feeMinor: attempt.feeMinor,
          payoutRwf: attempt.payoutMinor / NB_MINOR_PER_UNIT,
          earnedMinor: attempt.split.earned,
          purchasedMinor: attempt.split.purchased,
          payoutMethod: input.payoutMethod?.trim() || null,
          payoutDestination: input.payoutDestination?.trim() || null,
          note: input.note?.trim() || null,
        };

        if (attempt.queued) {
          const request = await tx.nbRedemptionRequest.create({
            data: { ...baseRequest, status: "QUEUED" },
          });
          return {
            requestId: request.id,
            reference: request.reference,
            status: "QUEUED" as const,
            redeemedMinor: 0n,
            redeemed: "0.00",
            feeMinor: attempt.feeMinor,
            fee: formatNb(attempt.feeMinor),
            payoutRwf: (attempt.payoutMinor / NB_MINOR_PER_UNIT).toString(),
            balance: formatNb(attempt.balanceMinor),
            queued: true,
          };
        }

        await persistState(tx, config.treasuryId, config.version, attempt.state);
        const request = await tx.nbRedemptionRequest.create({
          data: { ...baseRequest, status: "PENDING_PAYOUT" },
        });
        const metadata = (bucket: "EARNED" | "PURCHASED"): Prisma.InputJsonValue => ({
          kind: "REDEMPTION",
          reference,
          requestId: request.id,
          bucket,
        });
        if (attempt.split.earned > 0n) {
          await debitBucketEntry(tx, {
            userId: input.userId,
            bucket: "EARNED",
            amountMinor: attempt.split.earned,
            metadata: metadata("EARNED"),
          });
        }
        if (attempt.split.purchased > 0n) {
          await debitBucketEntry(tx, {
            userId: input.userId,
            bucket: "PURCHASED",
            amountMinor: attempt.split.purchased,
            metadata: metadata("PURCHASED"),
          });
        }
        if (attempt.feeMinor > 0n) {
          await recordRevenueInTx(tx, {
            source: "REDEMPTION_FEE",
            amountMinor: attempt.feeMinor,
            reference,
            metadata: { requestId: request.id, userId: input.userId },
          });
        }

        return {
          requestId: request.id,
          reference,
          status: "PENDING_PAYOUT" as const,
          redeemedMinor: input.amountMinor,
          redeemed: formatNb(input.amountMinor),
          feeMinor: attempt.feeMinor,
          fee: formatNb(attempt.feeMinor),
          payoutRwf: request.payoutRwf.toString(),
          balance: formatNb(attempt.balanceMinor - input.amountMinor),
          queued: false,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export async function listRedemptions(
  prisma: PrismaLike,
  input: { userId?: string; status?: RedemptionStatus; limit?: number } = {},
) {
  const rows = await prisma.nbRedemptionRequest.findMany({
    where: {
      ...(input.userId ? { userId: input.userId } : {}),
      ...(input.status ? { status: input.status } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(input.limit ?? 20, 1), 100),
  });
  return rows.map((row) => ({
    ...serializeRedemption(row),
    userId: row.userId,
    earnedMinor: row.earnedMinor.toString(),
    purchasedMinor: row.purchasedMinor.toString(),
    payoutMethod: row.payoutMethod,
    payoutDestination: row.payoutDestination,
    externalReference: row.externalReference,
    note: row.note,
    processedById: row.processedById,
    processedAt: row.processedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

/**
 * Queue operations:
 *   APPROVE    - a QUEUED request can now be backed; debit + move to PENDING_PAYOUT
 *   MARK_PAID  - cash payout has been sent; PENDING_PAYOUT -> PAID
 *   REJECT     - a QUEUED request is refused without moving money
 */
export async function processRedemptionRequest(
  prisma: PrismaClient,
  input: {
    requestId: string;
    action: "APPROVE" | "MARK_PAID" | "REJECT";
    processedById: string;
    externalReference?: string | null;
    note?: string | null;
  },
) {
  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const request = await tx.nbRedemptionRequest.findUnique({ where: { id: input.requestId } });
        if (!request) {
          throw notFound("Redemption request not found.");
        }
        const now = new Date();

        if (input.action === "REJECT") {
          if (request.status !== "QUEUED") {
            throw conflict("Only a queued redemption can be rejected.");
          }
          const updated = await tx.nbRedemptionRequest.update({
            where: { id: request.id },
            data: {
              status: "REJECTED",
              processedById: input.processedById,
              processedAt: now,
              note: input.note?.trim() || request.note,
            },
          });
          await writeAuditLog(tx, {
            actorId: input.processedById,
            targetUserId: request.userId,
            action: "wallet.redemption.rejected",
            entityType: "nb_redemption_request",
            entityId: request.id,
            metadata: { reference: request.reference, note: input.note?.trim() || null },
          });
          return { ...serializeRedemption(updated), userId: updated.userId };
        }

        if (input.action === "MARK_PAID") {
          if (request.status !== "PENDING_PAYOUT") {
            throw conflict("Only a pending payout can be marked paid.");
          }
          const externalReference = input.externalReference?.trim();
          if (!externalReference) {
            throw badRequest("A payout reference is required before marking a redemption paid.");
          }
          const updated = await tx.nbRedemptionRequest.update({
            where: { id: request.id },
            data: {
              status: "PAID",
              externalReference,
              processedById: input.processedById,
              processedAt: now,
              note: input.note?.trim() || request.note,
            },
          });
          await writeAuditLog(tx, {
            actorId: input.processedById,
            targetUserId: request.userId,
            action: "wallet.redemption.paid",
            entityType: "nb_redemption_request",
            entityId: request.id,
            metadata: { reference: request.reference, externalReference, payoutRwf: request.payoutRwf.toString() },
          });
          return { ...serializeRedemption(updated), userId: updated.userId };
        }

        if (request.status !== "QUEUED") {
          throw conflict("Only a queued redemption can be approved.");
        }
        const config = await ensureMonetaryConfig(tx);
        const account = await tx.walletAccount.findUnique({ where: { userId: request.userId } });
        if (!account) {
          throw notFound("Wallet not found.");
        }
        const attempt = await attemptRedemption(tx, config, account.id, request.amountMinor);
        if (attempt.queued) {
          throw conflict("The backing bucket is still short; this request must stay queued.");
        }
        await persistState(tx, config.treasuryId, config.version, attempt.state);
        const updated = await tx.nbRedemptionRequest.update({
          where: { id: request.id },
          data: {
            status: "PENDING_PAYOUT",
            feeMinor: attempt.feeMinor,
            payoutRwf: attempt.payoutMinor / NB_MINOR_PER_UNIT,
            earnedMinor: attempt.split.earned,
            purchasedMinor: attempt.split.purchased,
            processedById: input.processedById,
            processedAt: now,
            note: input.note?.trim() || request.note,
          },
        });
        const metadata = (bucket: "EARNED" | "PURCHASED"): Prisma.InputJsonValue => ({
          kind: "REDEMPTION",
          reference: request.reference,
          requestId: request.id,
          bucket,
          approvedFromQueue: true,
        });
        if (attempt.split.earned > 0n) {
          await debitBucketEntry(tx, {
            userId: request.userId,
            bucket: "EARNED",
            amountMinor: attempt.split.earned,
            metadata: metadata("EARNED"),
          });
        }
        if (attempt.split.purchased > 0n) {
          await debitBucketEntry(tx, {
            userId: request.userId,
            bucket: "PURCHASED",
            amountMinor: attempt.split.purchased,
            metadata: metadata("PURCHASED"),
          });
        }
        if (attempt.feeMinor > 0n) {
          await recordRevenueInTx(tx, {
            source: "REDEMPTION_FEE",
            amountMinor: attempt.feeMinor,
            reference: request.reference,
            metadata: { requestId: request.id, userId: request.userId, approvedFromQueue: true },
          });
        }
        await writeAuditLog(tx, {
          actorId: input.processedById,
          targetUserId: request.userId,
          action: "wallet.redemption.approved",
          entityType: "nb_redemption_request",
          entityId: request.id,
          metadata: {
            reference: request.reference,
            amountMinor: request.amountMinor.toString(),
            feeMinor: attempt.feeMinor.toString(),
            payoutRwf: (attempt.payoutMinor / NB_MINOR_PER_UNIT).toString(),
          },
        });
        return { ...serializeRedemption(updated), userId: updated.userId };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

/* -------------------------------------------------------------------------- */
/* P2P transfers (internal, free, bucket-preserving)                          */
/* -------------------------------------------------------------------------- */

export interface InternalTransferInput {
  senderId: string;
  recipientId: string;
  amountMinor: bigint;
  kind: "CHAT" | "P2P";
  chatId?: string | null;
  clientRequestId?: string | null;
  note?: string | null;
  reference?: string;
  metadata?: Prisma.InputJsonValue;
}

export async function transferInternal(
  prisma: PrismaClient,
  input: InternalTransferInput,
) {
  if (input.senderId === input.recipientId) {
    throw badRequest("You cannot send NotsipBooks to yourself.");
  }
  if (input.amountMinor <= 0n) {
    throw badRequest("Transfer amount must be positive.");
  }
  const clientRequestId = input.clientRequestId?.trim() || null;

  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        if (clientRequestId) {
          const existing = await tx.walletTransfer.findFirst({
            where: { senderId: input.senderId, clientRequestId },
            include: { senderWallet: true, recipientWallet: true },
          });
          if (existing) {
            const feeEvent = await tx.nbRevenueEvent.findUnique({
              where: { source_reference: { source: "TRANSFER_FEE", reference: existing.reference } },
            });
            const feeMinor = feeEvent?.amountMinor ?? 0n;
            const feeAllocation = splitFeeAllocation(feeMinor);
            const feeMetadata = (feeEvent?.metadata ?? {}) as Record<string, unknown>;
            const metadataBigInt = (key: string) => {
              const value = feeMetadata[key];
              return typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : 0n;
            };
            return {
              transfer: existing,
              senderWallet: existing.senderWallet,
              recipientWallet: existing.recipientWallet,
              split: { earned: 0n, purchased: 0n },
              feeMinor,
              feeSplit: {
                earned: metadataBigInt("feeEarnedMinor"),
                purchased: metadataBigInt("feePurchasedMinor"),
              },
              feeAllocation,
              totalDebitMinor: notsipToMinor(existing.amountNotsip) + feeMinor,
              duplicate: true,
            };
          }
        }

        let quote;
        try {
          quote = quoteTransferFee(input.amountMinor);
        } catch (error) {
          if (error instanceof MonetaryError) {
            throw badRequest(error.message);
          }
          throw error;
        }
        const config = await ensureMonetaryConfig(tx);
        const senderWallet = await ensureWallet(tx, input.senderId);
        const recipientWallet = await ensureWallet(tx, input.recipientId);
        const earned = await bucketBalance(tx, senderWallet.id, ["NB_EARN"]);
        const purchased = await bucketBalance(tx, senderWallet.id, ["NB_PURCHASE"]);
        let debits: ReturnType<typeof planTransferDebits>;
        try {
          debits = planTransferDebits(input.amountMinor, quote.feeMinor, earned, purchased);
        } catch (error) {
          if (error instanceof MonetaryError) {
            throw badRequest(
              `Insufficient balance: sending ${formatNb(input.amountMinor)} NB requires ${formatNb(quote.feeMinor)} NB fee on top.`,
            );
          }
          throw error;
        }
        const split = debits.amount;
        const feeAllocation = splitFeeAllocation(quote.feeMinor);
        const reference = input.reference ?? `NBX-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
        const transfer = await tx.walletTransfer.create({
          data: {
            reference,
            senderWalletId: senderWallet.id,
            recipientWalletId: recipientWallet.id,
            senderId: input.senderId,
            recipientId: input.recipientId,
            chatId: input.chatId ?? null,
            clientRequestId,
            amountNotsip: minorToDecimal(input.amountMinor),
            note: input.note?.trim() || null,
          },
        });
        const baseMetadata =
          input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata)
            ? (input.metadata as Record<string, unknown>)
            : {};
        const move = async (bucket: NbBucket, amountMinor: bigint) => {
          if (amountMinor <= 0n) return;
          const bucketName = bucket === "EARNED" ? "EARNED" : "PURCHASED";
          await debitBucketEntry(tx, {
            userId: input.senderId,
            bucket: bucketName,
            amountMinor,
            transferId: transfer.id,
            metadata: {
              ...baseMetadata,
              kind: input.kind === "CHAT" ? "CHAT_SEND" : "P2P_SEND",
              reference,
              counterpartyId: input.recipientId,
              bucket: bucketName,
            } as Prisma.InputJsonValue,
          });
          await creditBucketEntry(tx, {
            userId: input.recipientId,
            bucket: bucketName,
            amountMinor,
            transferId: transfer.id,
            metadata: {
              ...baseMetadata,
              kind: input.kind === "CHAT" ? "CHAT_RECEIVE" : "P2P_RECEIVE",
              reference,
              counterpartyId: input.senderId,
              bucket: bucketName,
            } as Prisma.InputJsonValue,
          });
        };
        await move("EARNED", split.earned);
        await move("PURCHASED", split.purchased);

        const feeLedgerMetadata = (bucket: "EARNED" | "PURCHASED"): Prisma.InputJsonValue => ({
          ...baseMetadata,
          kind: "TRANSFER_FEE",
          reference,
          bucket,
          feeMinor: quote.feeMinor.toString(),
          allocation: {
            opsMinor: feeAllocation.opsMinor.toString(),
            communityMinor: feeAllocation.communityMinor.toString(),
            ownerMinor: feeAllocation.ownerMinor.toString(),
            gameBankrollMinor: feeAllocation.gameBankrollMinor.toString(),
          },
        });
        if (debits.fee.earned > 0n) {
          await debitBucketEntry(tx, {
            userId: input.senderId,
            bucket: "EARNED",
            amountMinor: debits.fee.earned,
            transferId: transfer.id,
            metadata: feeLedgerMetadata("EARNED"),
          });
        }
        if (debits.fee.purchased > 0n) {
          await debitBucketEntry(tx, {
            userId: input.senderId,
            bucket: "PURCHASED",
            amountMinor: debits.fee.purchased,
            transferId: transfer.id,
            metadata: feeLedgerMetadata("PURCHASED"),
          });
        }

        const nextState = applyTransferFeeToState(config.state, debits.fee.earned, debits.fee.purchased);
        await persistState(tx, config.treasuryId, config.version, nextState);
        await recordRevenueInTx(tx, {
          source: "TRANSFER_FEE",
          amountMinor: quote.feeMinor,
          reference,
          metadata: {
            transferId: transfer.id,
            senderId: input.senderId,
            recipientId: input.recipientId,
            kind: input.kind,
            tierIndex: quote.tierIndex,
            feeMinor: quote.feeMinor.toString(),
            feeEarnedMinor: debits.fee.earned.toString(),
            feePurchasedMinor: debits.fee.purchased.toString(),
            allocation: {
              opsMinor: feeAllocation.opsMinor.toString(),
              communityMinor: feeAllocation.communityMinor.toString(),
              ownerMinor: feeAllocation.ownerMinor.toString(),
              gameBankrollMinor: feeAllocation.gameBankrollMinor.toString(),
            },
          },
        });

        const [freshSender, freshRecipient] = await Promise.all([
          tx.walletAccount.findUniqueOrThrow({ where: { id: senderWallet.id } }),
          tx.walletAccount.findUniqueOrThrow({ where: { id: recipientWallet.id } }),
        ]);
        return {
          transfer,
          senderWallet: freshSender,
          recipientWallet: freshRecipient,
          split,
          feeMinor: quote.feeMinor,
          feeSplit: debits.fee,
          feeAllocation,
          totalDebitMinor: quote.totalDebitMinor,
          duplicate: false,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

/* -------------------------------------------------------------------------- */
/* Wallet overview / activity                                                 */
/* -------------------------------------------------------------------------- */

export async function listWalletActivity(
  prisma: PrismaLike,
  userId: string,
  limit = 30,
) {
  const account = await prisma.walletAccount.findUnique({ where: { userId } });
  if (!account) {
    return [];
  }
  const rows = await prisma.walletLedgerEntry.findMany({
    where: { walletAccountId: account.id },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
  });

  return rows.map((row) => ({
    id: row.id,
    direction: row.direction,
    entryType: row.entryType,
    amountNotsip: row.amountNotsip.toFixed(2),
    amount: row.amountNotsip.toFixed(2),
    balanceAfter: row.balanceAfter.toFixed(2),
    metadata: row.metadata,
    transferId: row.transferId,
    operationId: row.operationId,
    createdAt: row.createdAt,
  }));
}

/**
 * Everything the wallet screen needs in one call: spendable buckets, the
 * activation stake, today's earning allowance, recent ledger activity, recent
 * redemption requests and recent earning events. Derives balances from the
 * ledger; never trusts a cached total alone.
 */
export async function getWalletOverview(prisma: PrismaClient, userId: string) {
  const config = await ensureMonetaryConfig(prisma);
  const account = await prisma.walletAccount.upsert({
    where: { userId },
    update: {},
    create: { userId, balanceNotsip: new Prisma.Decimal(0) },
  });

  const [
    earned,
    purchased,
    issuedToday,
    stake,
    activity,
    redemptions,
    earningEvents,
    contactsCount,
  ] = await Promise.all([
    bucketBalance(prisma, account.id, ["NB_EARN"]),
    bucketBalance(prisma, account.id, ["NB_PURCHASE"]),
    earnedIssuedToUserToday(prisma, userId),
    prisma.stakeAccount.findUnique({ where: { userId } }),
    listWalletActivity(prisma, userId, 25),
    prisma.nbRedemptionRequest.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.nbEarningEvent.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.walletContact.count({ where: { ownerId: userId } }),
  ]);

  const spendable = earned + purchased;
  const staked = stake?.balanceMinor ?? 0n;
  const remainingToday = config.policy.perUserDailyCap - issuedToday;
  const now = new Date();
  const miningDay = miningDayIndex(config.createdAt, now);
  const miningCap = miningRewardMinor({
    dayIndex: miningDay,
    poolRemainingMinor: config.genesisRemainingMinor,
  });

  return {
    wallet: {
      id: account.id,
      balanceNotsip: formatNb(spendable),
      balanceNotsipText: formatNb(spendable),
      earnedNotsip: formatNb(earned),
      purchasedNotsip: formatNb(purchased),
      stakedNotsip: formatNb(staked),
      transferPinConfigured: Boolean(account.transferPinHash),
      transferPinSetAt: account.transferPinSetAt,
    },
    buckets: {
      earned: formatNb(earned),
      purchased: formatNb(purchased),
      staked: formatNb(staked),
      total: formatNb(spendable + staked),
    },
    peg: { currency: "RWF" as const, rwfPerNotsipbook: 1 },
    stake: {
      staked: formatNb(staked),
      status: stake?.status ?? "NONE",
      minStake: formatNb(config.policy.minStake),
      lockedAt: stake?.lockedAt ?? null,
    },
    earning: {
      issuedToday: formatNb(issuedToday),
      remainingToday: formatNb(remainingToday > 0n ? remainingToday : 0n),
      perUserDailyCap: formatNb(config.policy.perUserDailyCap),
      dailyIssuanceCap: formatNb(config.policy.dailyIssuanceCap),
      rules: Object.entries(EARN_RULES).map(([source, amount]) => ({
        source,
        amount: formatNb(amount),
      })),
    },
    mining: {
      dayIndex: miningDay,
      rewardCap: formatNb(miningCap),
      baseReward: formatNb(miningBaseRewardMinor(miningDay)),
      poolRemaining: formatNb(config.genesisRemainingMinor),
      formula: "min(25 NB, pool remaining, max(1 NB, 8 NB - day x 0.08 NB))",
      decayPerDay: formatNb(MINING_RULES.decayPerDayMinor),
      minReward: formatNb(MINING_RULES.minRewardMinor),
      maxReward: formatNb(MINING_RULES.maxRewardMinor),
      perUserDailyCap: formatNb(MINING_RULES.perUserDailyCapMinor),
    },
    transferFees: {
      minSend: formatNb(1n * NB_MINOR_PER_UNIT),
      maxSend: formatNb(2_000_000n * NB_MINOR_PER_UNIT),
      senderPaysFeeOnTop: true,
      allocationBps: FEE_ALLOCATION_BPS,
      schedule: TRANSFER_FEE_TIERS.map((tier) => ({
        min: formatNb(tier.minMinor),
        max: formatNb(tier.maxMinor),
        fee: formatNb(tier.feeMinor),
      })),
    },
    activity,
    redemptions: redemptions.map((row) => ({
      ...serializeRedemption(row as {
        id: string;
        reference: string;
        status: RedemptionStatus;
        amountMinor: bigint;
        feeMinor: bigint;
        payoutRwf: bigint;
      }),
      payoutMethod: row.payoutMethod,
      payoutDestination: row.payoutDestination,
      externalReference: row.externalReference,
      note: row.note,
      processedAt: row.processedAt,
      createdAt: row.createdAt,
    })),
    earningEvents: earningEvents.map((event) => ({
      id: event.id,
      source: event.source,
      workRef: event.workRef,
      status: event.status,
      amountRequested: formatNb(event.amountRequestedMinor),
      amountGranted: formatNb(event.amountGrantedMinor),
      refusReason: event.refusReason,
      issuedAt: event.issuedAt,
      createdAt: event.createdAt,
    })),
    contactsCount,
  };
}

/* -------------------------------------------------------------------------- */
/* Wallet helpers                                                             */
/* -------------------------------------------------------------------------- */

export function notsipToMinor(value: Prisma.Decimal): bigint {
  return BigInt(value.mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toFixed(0));
}

export function minorFromWholeRwf(wholeRwf: bigint): bigint {
  return wholeRwf * NB_MINOR_PER_UNIT;
}

export function minorToDecimal(minor: bigint): Prisma.Decimal {
  return new Prisma.Decimal(minor.toString()).div(100);
}

export async function bucketBalance(
  prisma: PrismaLike,
  walletAccountId: string,
  entryTypes: ("NB_EARN" | "NB_PURCHASE")[],
): Promise<bigint> {
  const wantsEarned = entryTypes.includes("NB_EARN");
  const wantsPurchased = entryTypes.includes("NB_PURCHASE");
  const sum = async (
    direction: "CREDIT" | "DEBIT",
    types: ("NB_EARN" | "NB_PURCHASE" | "NB_STAKE" | "NB_STAKE_RELEASE" | "NB_STAKE_SLASH")[],
  ) => {
    const row = await prisma.walletLedgerEntry.aggregate({
      where: { walletAccountId, entryType: { in: types }, direction },
      _sum: { amountNotsip: true },
    });
    return notsipToMinor(row._sum.amountNotsip ?? new Prisma.Decimal(0));
  };

  let total = 0n;
  if (wantsEarned) {
    const credits = await sum("CREDIT", ["NB_EARN", "NB_STAKE_RELEASE"]);
    const debits = await sum("DEBIT", ["NB_EARN", "NB_STAKE", "NB_STAKE_SLASH"]);
    total += credits - debits;
  }
  if (wantsPurchased) {
    const credits = await sum("CREDIT", ["NB_PURCHASE"]);
    const debits = await sum("DEBIT", ["NB_PURCHASE"]);
    total += credits - debits;
  }
  return total > 0n ? total : 0n;
}

async function creditWallet(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    amountMinor: bigint;
    entryType: "NB_EARN" | "NB_PURCHASE" | "NB_STAKE_RELEASE";
    metadata: Prisma.InputJsonValue;
  },
): Promise<{ balanceMinor: bigint }> {
  const account = await tx.walletAccount.upsert({
    where: { userId: input.userId },
    create: { userId: input.userId, balanceNotsip: new Prisma.Decimal(0) },
    update: {},
  });
  const delta = minorToDecimal(input.amountMinor);
  const updated = await tx.walletAccount.update({
    where: { id: account.id },
    data: { balanceNotsip: { increment: delta } },
  });
  await tx.walletLedgerEntry.create({
    data: {
      walletAccountId: account.id,
      direction: "CREDIT",
      entryType: input.entryType,
      amountNotsip: delta,
      balanceAfter: updated.balanceNotsip,
      metadata: input.metadata,
    },
  });
  return { balanceMinor: notsipToMinor(updated.balanceNotsip) };
}

async function debitWallet(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    amountMinor: bigint;
    entryType: "NB_REDEEM" | "NB_STAKE" | "NB_STAKE_SLASH" | "NB_FEE_BURN";
    metadata: Prisma.InputJsonValue;
  },
): Promise<{ balanceMinor: bigint }> {
  const account = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
  if (!account) {
    throw notFound("Wallet not found.");
  }
  const delta = minorToDecimal(input.amountMinor);
  if (notsipToMinor(account.balanceNotsip) < input.amountMinor) {
    throw forbidden("Insufficient notsipbook balance.");
  }
  const updated = await tx.walletAccount.update({
    where: { id: account.id },
    data: { balanceNotsip: { decrement: delta } },
  });
  await tx.walletLedgerEntry.create({
    data: {
      walletAccountId: account.id,
      direction: "DEBIT",
      entryType: input.entryType,
      amountNotsip: delta,
      balanceAfter: updated.balanceNotsip,
      metadata: input.metadata,
    },
  });
  return { balanceMinor: notsipToMinor(updated.balanceNotsip) };
}

/* -------------------------------------------------------------------------- */
/* Activation stake                                                           */
/* -------------------------------------------------------------------------- */

export interface StakeView {
  staked: string;
  status: "ACTIVE" | "RELEASED" | "SLASHED";
  balance: string;
}

/**
 * Lock earned notsipbooks as the activation deposit. The money is still a
 * liability, it is simply not spendable - which is exactly what makes a fake
 * account expensive.
 */
export async function lockActivationStake(
  prisma: PrismaClient,
  input: { userId: string; amountMinor?: bigint },
): Promise<StakeView> {
  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const amount = input.amountMinor ?? config.policy.minStake;

        const account = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
        if (!account) {
          throw notFound("Wallet not found.");
        }
        const earned = await bucketBalance(tx, account.id, ["NB_EARN"]);
        if (earned < amount) {
          throw badRequest(
            `You need ${formatNb(amount)} earned notsipbooks to activate. Earn them by completing verified work.`,
          );
        }

        const { state } = lockStake(config.state, config.policy, amount);
        await persistState(tx, config.treasuryId, config.version, state);
        await debitWallet(tx, {
          userId: input.userId,
          amountMinor: amount,
          entryType: "NB_STAKE",
          metadata: { reason: "activation" },
        });

        const stake = await tx.stakeAccount.upsert({
          where: { userId: input.userId },
          create: {
            userId: input.userId,
            balanceMinor: amount,
            status: "ACTIVE",
            lockedAt: new Date(),
          },
          update: {
            balanceMinor: { increment: amount },
            status: "ACTIVE",
            lockedAt: new Date(),
          },
        });

        return {
          staked: formatNb(stake.balanceMinor),
          status: stake.status,
          balance: formatNb(notsipToMinor(account.balanceNotsip) - amount),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export async function releaseActivationStake(
  prisma: PrismaClient,
  input: { userId: string },
): Promise<StakeView> {
  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const stake = await tx.stakeAccount.findUnique({ where: { userId: input.userId } });
        if (!stake || stake.balanceMinor <= 0n) {
          throw badRequest("There is no locked stake to release.");
        }

        const { state } = releaseStake(config.state, stake.balanceMinor);
        await persistState(tx, config.treasuryId, config.version, state);
        const credit = await creditWallet(tx, {
          userId: input.userId,
          amountMinor: stake.balanceMinor,
          entryType: "NB_STAKE_RELEASE",
          metadata: { reason: "stake_release" },
        });

        await tx.stakeAccount.update({
          where: { userId: input.userId },
          data: { balanceMinor: 0n, status: "RELEASED", releasedAt: new Date() },
        });

        return { staked: "0.00", status: "RELEASED" as const, balance: formatNb(credit.balanceMinor) };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

/**
 * Proven fraud: burn the locked activation stake. The money is destroyed, not
 * transferred. The wallet balance was already reduced when the stake was
 * locked, so no extra wallet debit is written - only the stake and treasury
 * liability counters move, with an audit record naming the reviewer.
 */
export async function slashActivationStake(
  prisma: PrismaClient,
  input: { userId: string; reason: string; slashedById: string },
): Promise<StakeView & { slashed: string; reason: string }> {
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw badRequest("A slash reason of at least 5 characters is required.");
  }
  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const stake = await tx.stakeAccount.findUnique({ where: { userId: input.userId } });
        if (!stake || stake.balanceMinor <= 0n) {
          throw badRequest("There is no locked stake to slash.");
        }

        const { state } = slashStake(config.state, stake.balanceMinor);
        await persistState(tx, config.treasuryId, config.version, state);
        const updated = await tx.stakeAccount.update({
          where: { userId: input.userId },
          data: {
            balanceMinor: 0n,
            slashedMinor: { increment: stake.balanceMinor },
            status: "SLASHED",
            lastSlashedAt: new Date(),
            lastSlashedReason: reason,
          },
        });
        await writeAuditLog(tx, {
          actorId: input.slashedById,
          targetUserId: input.userId,
          action: "wallet.stake.slashed",
          entityType: "stake_account",
          entityId: updated.id,
          metadata: { slashedMinor: stake.balanceMinor.toString(), reason },
        });

        const account = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
        return {
          staked: "0.00",
          status: "SLASHED" as const,
          balance: formatNb(notsipToMinor(account?.balanceNotsip ?? new Prisma.Decimal(0))),
          slashed: formatNb(stake.balanceMinor),
          reason,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

/* -------------------------------------------------------------------------- */
/* Reporting                                                                  */
/* -------------------------------------------------------------------------- */

function snapshot(state: MonetaryState): Record<string, string> {
  return {
    trailing30dRevenue: state.trailing30dRevenue.toString(),
    float: state.float.toString(),
    revenueReserve: state.revenueReserve.toString(),
    purchasedOutstanding: state.purchasedOutstanding.toString(),
    earnedOutstanding: state.earnedOutstanding.toString(),
    staked: state.staked.toString(),
  };
}

/**
 * Trailing 30-day realized revenue. Revenue is realized when it is recorded in
 * `nb_revenue_events` (redemption fees, platform fees, service fees). This
 * recomputes the cached total from the event log and updates the treasury row.
 * Reserve funding events are balance-sheet allocations, not revenue.
 */
export async function recomputeTrailingRevenue(prisma: PrismaClient): Promise<bigint> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const revenue = await prisma.nbRevenueEvent.aggregate({
    where: { realizedAt: { gte: since }, source: { not: "RESERVE_FUNDING" } },
    _sum: { amountMinor: true },
  });
  const total = revenue._sum.amountMinor ?? 0n;
  await prisma.nbTreasury.updateMany({
    where: { scope: TREASURY_SCOPE },
    data: { trailing30dRevenueMinor: total, version: { increment: 1 } },
  });
  return total;
}

export interface MonetaryReport {
  pegRwfPerNotsipbook: number;
  currency: "RWF";
  moneyInCirculation: { purchased: string; earned: string; staked: string; total: string };
  backing: { float: string; revenueReserve: string; total: string };
  coverage: {
    ratio: number;
    fullyCovered: boolean;
    earnedCoverageMonths: number;
    shortfall: string;
  };
  issuance: {
    earnedLifetime: string;
    redeemedLifetime: string;
    feesBurned: string;
    entitlementToday: string;
    policy: {
      currency: "RWF";
      peg: 1;
      coverageMonths: number;
      dailyIssuanceCap: string;
      perUserDailyCap: string;
      minStake: string;
      platformFeeBps: number;
      redemptionFeeBps: number;
    };
  };
  fees: {
    schedule: Array<{ min: string; max: string; fee: string }>;
    minSend: string;
    maxSend: string;
    senderPaysFeeOnTop: boolean;
    allocation: {
      totalFees: string;
      ops: string;
      community: string;
      owner: string;
      gameBankroll: string;
      bps: { ops: number; community: number; owner: number; gameBankroll: number };
    };
  };
  mining: {
    dayIndex: number;
    baseReward: string;
    rewardCap: string;
    poolRemaining: string;
    formula: string;
    decayPerDay: string;
    minReward: string;
    maxReward: string;
    perUserDailyCap: string;
  };
  stressTests: Array<{
    key: string;
    label: string;
    description: string;
    assets: string;
    liabilities: string;
    coverageRatio: number;
    fullyCovered: boolean;
    shortfall: string;
    earnedCoverageMonths: number;
    policyBreach: boolean;
  }>;
  computedAt: string;
}

function parseMinorString(value: unknown): bigint | null {
  return typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : null;
}

export async function monetaryReport(prisma: PrismaClient): Promise<MonetaryReport> {
  const config = await ensureMonetaryConfig(prisma);
  const report = solvency(config.state, config.policy);
  const now = new Date();
  const miningDay = miningDayIndex(config.createdAt, now);
  const miningCap = miningRewardMinor({
    dayIndex: miningDay,
    poolRemainingMinor: config.genesisRemainingMinor,
  });
  const feeEvents = await prisma.nbRevenueEvent.findMany({
    where: { source: "TRANSFER_FEE" },
    select: { amountMinor: true, metadata: true },
  });
  let feesTotal = 0n;
  let opsTotal = 0n;
  let communityTotal = 0n;
  let ownerTotal = 0n;
  let gameBankrollTotal = 0n;
  for (const event of feeEvents) {
    const fallback = splitFeeAllocation(event.amountMinor);
    const metadata =
      event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
        ? (event.metadata as Record<string, unknown>)
        : {};
    const allocation =
      metadata.allocation && typeof metadata.allocation === "object" && !Array.isArray(metadata.allocation)
        ? (metadata.allocation as Record<string, unknown>)
        : {};
    const parsedOps = parseMinorString(allocation.opsMinor);
    const parsedCommunity = parseMinorString(allocation.communityMinor);
    const parsedOwner = parseMinorString(allocation.ownerMinor);
    const parsedGame = parseMinorString(allocation.gameBankrollMinor);
    const useStored =
      parsedOps !== null && parsedCommunity !== null && parsedOwner !== null && parsedGame !== null;
    feesTotal += event.amountMinor;
    opsTotal += useStored ? parsedOps : fallback.opsMinor;
    communityTotal += useStored ? parsedCommunity : fallback.communityMinor;
    ownerTotal += useStored ? parsedOwner : fallback.ownerMinor;
    gameBankrollTotal += useStored ? parsedGame : fallback.gameBankrollMinor;
  }
  const stressTests = stressScenarios(config.state, config.policy).map((scenario) => ({
    key: scenario.key,
    label: scenario.label,
    description: scenario.description,
    assets: formatNb(scenario.assetsMinor),
    liabilities: formatNb(scenario.liabilitiesMinor),
    coverageRatio: Number(scenario.coverageRatio.toFixed(4)),
    fullyCovered: scenario.fullyCovered,
    shortfall: formatNb(scenario.shortfallMinor),
    earnedCoverageMonths: Number(scenario.earnedCoverageMonths.toFixed(2)),
    policyBreach: scenario.policyBreach,
  }));

  return {
    pegRwfPerNotsipbook: 1,
    currency: "RWF",
    moneyInCirculation: {
      purchased: formatNb(config.state.purchasedOutstanding),
      earned: formatNb(config.state.earnedOutstanding),
      staked: formatNb(config.state.staked),
      total: formatNb(config.state.purchasedOutstanding + config.state.earnedOutstanding + config.state.staked),
    },
    backing: {
      float: formatNb(config.state.float),
      revenueReserve: formatNb(config.state.revenueReserve),
      total: formatNb(config.state.float + config.state.revenueReserve),
    },
    coverage: {
      ratio: Number(report.ratio.toFixed(4)),
      fullyCovered: report.fullyCovered,
      earnedCoverageMonths: Number(report.earnedCoverageMonths.toFixed(2)),
      shortfall: formatNb(report.shortfall),
    },
    issuance: {
      earnedLifetime: formatNb(config.state.totalIssuedEarned),
      redeemedLifetime: formatNb(config.state.totalRedeemed),
      feesBurned: formatNb(config.state.totalFeesBurned),
      entitlementToday: formatNb(config.policy.dailyIssuanceCap),
      policy: {
        currency: config.policy.currency,
        peg: config.policy.peg,
        coverageMonths: config.policy.coverageMonths,
        dailyIssuanceCap: formatNb(config.policy.dailyIssuanceCap),
        perUserDailyCap: formatNb(config.policy.perUserDailyCap),
        minStake: formatNb(config.policy.minStake),
        platformFeeBps: config.policy.platformFeeBps,
        redemptionFeeBps: config.policy.redemptionFeeBps,
      },
    },
    fees: {
      schedule: TRANSFER_FEE_TIERS.map((tier) => ({
        min: formatNb(tier.minMinor),
        max: formatNb(tier.maxMinor),
        fee: formatNb(tier.feeMinor),
      })),
      minSend: formatNb(1n * NB_MINOR_PER_UNIT),
      maxSend: formatNb(2_000_000n * NB_MINOR_PER_UNIT),
      senderPaysFeeOnTop: true,
      allocation: {
        totalFees: formatNb(feesTotal),
        ops: formatNb(opsTotal),
        community: formatNb(communityTotal),
        owner: formatNb(ownerTotal),
        gameBankroll: formatNb(gameBankrollTotal),
        bps: FEE_ALLOCATION_BPS,
      },
    },
    mining: {
      dayIndex: miningDay,
      baseReward: formatNb(miningBaseRewardMinor(miningDay)),
      rewardCap: formatNb(miningCap),
      poolRemaining: formatNb(config.genesisRemainingMinor),
      formula: "min(25 NB, pool remaining, max(1 NB, 8 NB - day x 0.08 NB))",
      decayPerDay: formatNb(MINING_RULES.decayPerDayMinor),
      minReward: formatNb(MINING_RULES.minRewardMinor),
      maxReward: formatNb(MINING_RULES.maxRewardMinor),
      perUserDailyCap: formatNb(MINING_RULES.perUserDailyCapMinor),
    },
    stressTests,
    computedAt: now.toISOString(),
  };
}

/**
 * Anchor one day of earning events into a Merkle manifest. The manifest is what
 * gets timestamped, so a single 64-character root proves the whole day.
 */
export async function anchorDay(prisma: PrismaClient, day: Date): Promise<{ root: string; count: number; id: string }> {
  const from = startOfUtcDay(day);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);

  const events = await prisma.nbEarningEvent.findMany({
    where: { createdAt: { gte: from, lt: to } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, userId: true, source: true, amountGrantedMinor: true, createdAt: true },
  });

  const hashes = events.map((event) => earningEventLeaf(event));
  const manifest = anchorManifest(hashes, from.toISOString().slice(0, 10));
  const existing = await prisma.nbAnchorManifest.findUnique({ where: { anchorDate: from } });
  const rootChanged = Boolean(existing && existing.root !== manifest.root);

  const row = await prisma.nbAnchorManifest.upsert({
    where: { anchorDate: from },
    create: {
      anchorDate: from,
      entryCount: manifest.count,
      root: manifest.root,
      algorithm: manifest.algorithm,
    },
    update: {
      entryCount: manifest.count,
      root: manifest.root,
      algorithm: manifest.algorithm,
      // A proof only covers the exact root it was stamped for. If the day's
      // events changed, drop the old proof so the day is stamped again.
      ...(rootChanged
        ? {
            status: "PENDING" as const,
            proofRef: null,
            proofBase64: null,
            proofCalendar: null,
            anchoredAt: null,
            failureNote: null,
          }
        : {}),
    },
  });

  return { root: row.root, count: row.entryCount, id: row.id };
}

/** Translate a monetary error into an API error without leaking internals. */
export function asHttpError(error: unknown): never {
  if (error instanceof MonetaryError) {
    throw badRequest(error.message, { code: error.code });
  }
  throw error;
}

export type { LedgerEvent };
