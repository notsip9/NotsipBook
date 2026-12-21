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
import { randomUUID } from "node:crypto";

import { badRequest, forbidden, notFound } from "../../../backend/src/lib/errors";
import { createHash } from "node:crypto";

import {
  EARN_RULES,
  MonetaryError,
  NB_MINOR_PER_UNIT,
  anchorManifest,
  decideIssuance,
  formatNb,
  issuePurchased,
  lockStake,
  redeem,
  releaseStake,
  solvency,
  type LedgerEvent,
  type MonetaryPolicy,
  type MonetaryState,
  type NbBucket,
  type NbSource,
} from "./nb-monetary";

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

  const amount = input.amountMinor ?? rewardFor(input.source);
  if (amount <= 0n) {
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

        const decision = decideIssuance(config.state, config.policy, {
          source: input.source,
          amount,
          issuedToUserToday,
          issuedToday,
        });

        const event = await tx.nbEarningEvent.create({
          data: {
            userId: input.userId,
            source: input.source,
            workRef: input.workRef,
            idempotencyKey: randomUUID(),
            amountRequestedMinor: amount,
            amountGrantedMinor: decision.allowedAmount,
            status: decision.allowed ? (decision.allowedAmount === amount ? "GRANTED" : "PARTIAL") : "REFUSED",
            refusReason: decision.reason,
            stateSnapshot: snapshot(config.state) as Prisma.InputJsonValue,
            issuedAt: decision.allowed ? new Date() : null,
          },
        });

        if (!decision.allowed) {
          const wallet = await tx.walletAccount.findUnique({ where: { userId: input.userId } });
          return {
            grantedMinor: 0n,
            granted: "0.00",
            status: "REFUSED" as const,
            reason: decision.reason,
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

        const credit = await creditWallet(tx, {
          userId: input.userId,
          amountMinor: decision.allowedAmount,
          entryType: "NB_EARN",
          metadata: { source: input.source, workRef: input.workRef, eventId: event.id },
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

export interface PurchaseResult {
  purchasedMinor: bigint;
  purchased: string;
  balance: string;
  floatAfter: string;
}

/**
 * Someone pays francs in. Cash and liability move together, 1:1. In the pilot
 * the cash arrives through the agent network or a bank transfer; this function
 * assumes the cash confirmation already happened and records the issuance.
 */
export async function purchaseNotsipbooks(
  prisma: PrismaClient,
  input: { userId: string; amountRwf: bigint; externalReference: string },
): Promise<PurchaseResult> {
  if (input.amountRwf <= 0n) {
    throw badRequest("Purchase amount must be positive.");
  }
  if (!input.externalReference) {
    throw badRequest("A cash reference is required to issue purchased notsipbooks.");
  }

  return withTreasuryRetry(prisma, async () =>
    prisma.$transaction(
      async (tx) => {
        const config = await ensureMonetaryConfig(tx);
        const { state, event } = issuePurchased(config.state, config.policy, input.amountRwf);
        await persistState(tx, config.treasuryId, config.version, state);

        const credit = await creditWallet(tx, {
          userId: input.userId,
          amountMinor: event.amount,
          entryType: "NB_PURCHASE",
          metadata: { externalReference: input.externalReference },
        });

        return {
          purchasedMinor: event.amount,
          purchased: formatNb(event.amount),
          balance: formatNb(credit.balanceMinor),
          floatAfter: formatNb(state.float),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export interface RedemptionResultView {
  redeemedMinor: bigint;
  redeemed: string;
  feeMinor: bigint;
  fee: string;
  payoutRwf: string;
  balance: string;
  queued: boolean;
}

/**
 * Redeem notsipbooks for francs. Purchased NB is paid from float, earned NB
 * from the revenue reserve. A thin bucket queues the payout; it never changes
 * the peg.
 */
export async function redeemNotsipbooks(
  prisma: PrismaClient,
  input: { userId: string; amountMinor: bigint },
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
        const balanceMinor = notsipToMinor(account.balanceNotsip);
        if (input.amountMinor > balanceMinor) {
          throw badRequest("Redemption exceeds the available balance.");
        }

        // Earned first: it is the bucket we owe from our own revenue, and
        // spending it first keeps purchased float untouched for as long as possible.
        const earned = await bucketBalance(tx, account.id, ["NB_EARN"]);
        const purchased = await bucketBalance(tx, account.id, ["NB_PURCHASE"]);
        const bucket: NbBucket = earned >= input.amountMinor ? "EARNED" : purchased > 0n ? "PURCHASED" : "EARNED";
        const remaining = bucket === "EARNED" ? input.amountMinor : input.amountMinor < purchased ? input.amountMinor : purchased;
        if (bucket === "EARNED" && earned < input.amountMinor && purchased > 0n) {
          // Mixed redemption: drain earned, then purchased, in one debit.
          return mixedRedeem(tx, config, input.userId, account.id, input.amountMinor, earned, purchased);
        }
        if (remaining <= 0n) {
          throw badRequest("Nothing to redeem in this bucket.");
        }

        const result = redeem(config.state, config.policy, remaining, bucket);
        if (result.queued) {
          return {
            redeemedMinor: 0n,
            redeemed: "0.00",
            feeMinor: 0n,
            fee: "0.00",
            payoutRwf: "0",
            balance: formatNb(balanceMinor),
            queued: true,
          };
        }

        await persistState(tx, config.treasuryId, config.version, result.state);
        const debit = await debitWallet(tx, {
          userId: input.userId,
          amountMinor: remaining,
          entryType: "NB_REDEEM",
          metadata: { bucket, feeRwf: (result.feeRwf ?? 0n).toString(), payoutRwf: (result.payoutRwf ?? 0n).toString() },
        });

        return {
          redeemedMinor: remaining,
          redeemed: formatNb(remaining),
          feeMinor: minorFromWholeRwf(result.feeRwf ?? 0n),
          fee: formatNb(minorFromWholeRwf(result.feeRwf ?? 0n)),
          payoutRwf: (result.payoutRwf ?? 0n).toString(),
          balance: formatNb(debit.balanceMinor),
          queued: false,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

async function mixedRedeem(
  tx: Prisma.TransactionClient,
  config: MonetaryConfig,
  userId: string,
  walletId: string,
  amountMinor: bigint,
  earnedMinor: bigint,
  purchasedMinor: bigint,
): Promise<RedemptionResultView> {
  const fromEarned = earnedMinor;
  const fromPurchased = amountMinor - earnedMinor;
  if (fromPurchased > purchasedMinor) {
    throw badRequest("Redemption exceeds the available balance.");
  }

  const account = await tx.walletAccount.findUnique({ where: { id: walletId } });
  const balanceMinor = account ? notsipToMinor(account.balanceNotsip) : 0n;

  const earnedResult = redeem(config.state, config.policy, fromEarned, "EARNED");
  if (earnedResult.queued) {
    return {
      redeemedMinor: 0n,
      redeemed: "0.00",
      feeMinor: 0n,
      fee: "0.00",
      payoutRwf: "0",
      balance: formatNb(balanceMinor),
      queued: true,
    };
  }
  const purchasedResult = redeem(earnedResult.state, config.policy, fromPurchased, "PURCHASED");
  if (purchasedResult.queued) {
    return {
      redeemedMinor: 0n,
      redeemed: "0.00",
      feeMinor: 0n,
      fee: "0.00",
      payoutRwf: "0",
      balance: formatNb(balanceMinor),
      queued: true,
    };
  }

  await persistState(tx, config.treasuryId, config.version, purchasedResult.state);

  const feeRwf = (earnedResult.feeRwf ?? 0n) + (purchasedResult.feeRwf ?? 0n);
  const payoutRwf = (earnedResult.payoutRwf ?? 0n) + (purchasedResult.payoutRwf ?? 0n);

  const debit = await debitWallet(tx, {
    userId,
    amountMinor,
    entryType: "NB_REDEEM",
    metadata: {
      bucket: "MIXED",
      earnedMinor: fromEarned.toString(),
      purchasedMinor: fromPurchased.toString(),
      feeRwf: feeRwf.toString(),
      payoutRwf: payoutRwf.toString(),
    },
  });

  return {
    redeemedMinor: amountMinor,
    redeemed: formatNb(amountMinor),
    feeMinor: minorFromWholeRwf(feeRwf),
    fee: formatNb(minorFromWholeRwf(feeRwf)),
    payoutRwf: payoutRwf.toString(),
    balance: formatNb(debit.balanceMinor),
    queued: false,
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
  const credits = await prisma.walletLedgerEntry.aggregate({
    where: { walletAccountId, entryType: { in: entryTypes }, direction: "CREDIT" },
    _sum: { amountNotsip: true },
  });
  const debits = await prisma.walletLedgerEntry.aggregate({
    where: { walletAccountId, entryType: { in: entryTypes }, direction: "DEBIT" },
    _sum: { amountNotsip: true },
  });
  const creditMinor = notsipToMinor(credits._sum.amountNotsip ?? new Prisma.Decimal(0));
  const debitMinor = notsipToMinor(debits._sum.amountNotsip ?? new Prisma.Decimal(0));
  const total = creditMinor - debitMinor;
  return total > 0n ? total : 0n;
}

async function creditWallet(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    amountMinor: bigint;
    entryType: "NB_EARN" | "NB_PURCHASE";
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
          entryType: "NB_EARN",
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
 * Trailing 30-day realized revenue, taken from platform fee credits in the
 * ledger. Fees burned on merchant settlement count; fees that were merely
 * booked do not.
 */
export async function recomputeTrailingRevenue(prisma: PrismaClient): Promise<bigint> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const fees = await prisma.walletLedgerEntry.aggregate({
    where: {
      entryType: { in: ["PLATFORM_FEE", "NB_FEE_BURN"] },
      createdAt: { gte: since },
    },
    _sum: { amountNotsip: true },
  });
  return notsipToMinor(fees._sum.amountNotsip ?? new Prisma.Decimal(0));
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
  computedAt: string;
}

export async function monetaryReport(prisma: PrismaClient): Promise<MonetaryReport> {
  const config = await ensureMonetaryConfig(prisma);
  const report = solvency(config.state, config.policy);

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
    computedAt: new Date().toISOString(),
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
    orderBy: { createdAt: "asc" },
    select: { id: true, userId: true, source: true, amountGrantedMinor: true, createdAt: true },
  });

  const hashes = events.map((event) =>
    createHash("sha256")
      .update(`${event.id}:${event.userId}:${event.source}:${event.amountGrantedMinor}:${event.createdAt.toISOString()}`)
      .digest("hex"),
  );
  const manifest = anchorManifest(hashes, from.toISOString().slice(0, 10));

  const row = await prisma.nbAnchorManifest.upsert({
    where: { anchorDate: from },
    create: {
      anchorDate: from,
      entryCount: manifest.count,
      root: manifest.root,
      algorithm: manifest.algorithm,
    },
    update: { entryCount: manifest.count, root: manifest.root, algorithm: manifest.algorithm },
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
