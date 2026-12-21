/**
 * NotsipBooks monetary core.
 *
 * One rule above all others: the unit is a *claim*, never an asset.
 *   1 NB = 1 RWF, always, and the peg is a policy we never move.
 *
 * Two issuance channels, never mixed:
 *
 *   PURCHASE  - someone pays francs in. We owe them NB and we hold the cash.
 *               Backed 1:1 by `float`. This is stored value.
 *
 *   EARN      - "mining": useful work performed on the platform (verifying a
 *               colleague, moderating, answering an accepted question, bringing
 *               a real merchant). Issued against realized revenue, not against
 *               a deposit. Backed by `revenueReserve` and disciplined by a
 *               coverage cap so the liability can never outrun the business.
 *
 * That split is what makes a mineable currency stable. Supply is not fixed by
 * hashing difficulty; it is fixed by revenue coverage. When the cap is reached,
 * rewards get smaller - the price never moves.
 *
 * All amounts are bigint minor units (1 NB = 100 minor) so no float rounding
 * ever touches a balance. RWF leaves the system in whole francs.
 */

import { createHash } from "node:crypto";

export const NB_MINOR_PER_UNIT = 100n;

export type NbSource =
  | "PURCHASE"
  | "EARN_VERIFICATION"
  | "EARN_MODERATION"
  | "EARN_REFERRAL"
  | "EARN_ANSWER"
  | "EARN_SERVICE"
  | "EARN_CONTENT";

export type NbBucket = "PURCHASED" | "EARNED";

export interface MonetaryState {
  /** Realized platform revenue over the trailing 30 days, minor units. */
  trailing30dRevenue: bigint;
  /** Cash held against purchased NB, minor units (1 RWF = 100 minor). */
  float: bigint;
  /** Cash set aside to redeem earned NB, minor units. */
  revenueReserve: bigint;
  /** Liability: purchased NB in circulation. */
  purchasedOutstanding: bigint;
  /** Liability: earned NB in circulation. */
  earnedOutstanding: bigint;
  /** Locked stake (identity gate), still a liability but not spendable. */
  staked: bigint;
  /** Lifetime counters, for the audit trail and the board deck. */
  totalIssuedEarned: bigint;
  totalRedeemed: bigint;
  totalFeesBurned: bigint;
}

export interface MonetaryPolicy {
  currency: "RWF";
  /** Francs per 1 NB. Immutable by design. */
  peg: 1;
  /** Earned liability may not exceed this many months of trailing revenue. */
  coverageMonths: number;
  /** Hard ceiling on earned issuance per calendar day. */
  dailyIssuanceCap: bigint;
  /** Ceiling per account per day, to stop one actor farming rewards. */
  perUserDailyCap: bigint;
  /** Stake required to activate an account (identity gate). */
  minStake: bigint;
  /** Fee taken on merchant settlement, burned. */
  platformFeeBps: number;
  /** Fee on cash redemption, retained as revenue. */
  redemptionFeeBps: number;
}

export type MonetaryErrorCode =
  | "INVALID_AMOUNT"
  | "ISSUANCE_CAP"
  | "PER_USER_CAP"
  | "INSUFFICIENT_FLOAT"
  | "INSUFFICIENT_RESERVE"
  | "STAKE_TOO_SMALL"
  | "UNKNOWN_SOURCE";

export class MonetaryError extends Error {
  readonly code: MonetaryErrorCode;

  constructor(code: MonetaryErrorCode, message: string) {
    super(message);
    this.name = "MonetaryError";
    this.code = code;
  }
}

export interface IssuanceRequest {
  source: NbSource;
  amount: bigint;
  /** Already issued to this account today. */
  issuedToUserToday: bigint;
  /** Already issued platform-wide today (earned channel only). */
  issuedToday: bigint;
}

export interface IssuanceDecision {
  allowed: boolean;
  /** What can actually be issued right now, after caps. */
  allowedAmount: bigint;
  reason?: MonetaryErrorCode;
}

export interface LedgerEvent {
  kind:
    | "ISSUE_EARNED"
    | "ISSUE_PURCHASED"
    | "REDEEM"
    | "SPEND"
    | "FEE_BURN"
    | "STAKE_LOCK"
    | "STAKE_RELEASE"
    | "STAKE_SLASH";
  bucket: NbBucket | "STAKED";
  amount: bigint;
  counterparty?: string;
  reference?: string;
  at: string;
}

const ZERO = 0n;

function assertPositive(amount: bigint): void {
  if (amount <= ZERO) {
    throw new MonetaryError("INVALID_AMOUNT", "Amount must be greater than zero.");
  }
}

function assertNonNegative(amount: bigint): void {
  if (amount < ZERO) {
    throw new MonetaryError("INVALID_AMOUNT", "Amount must not be negative.");
  }
}

export function isEarnSource(source: NbSource): boolean {
  return source.startsWith("EARN_");
}

/** Convert NB minor units to whole francs at the fixed peg. */
export function nbToWholeRwf(amount: bigint): bigint {
  assertNonNegative(amount);
  return amount / NB_MINOR_PER_UNIT;
}

/** Convert whole francs to NB minor units. */
export function wholeRwfToNb(amount: bigint): bigint {
  assertNonNegative(amount);
  return amount * NB_MINOR_PER_UNIT;
}

export function formatNb(amount: bigint): string {
  const negative = amount < ZERO;
  const abs = negative ? -amount : amount;
  const units = abs / NB_MINOR_PER_UNIT;
  const minor = abs % NB_MINOR_PER_UNIT;
  return `${negative ? "-" : ""}${units}.${minor.toString().padStart(2, "0")}`;
}

/**
 * The monetary rule that makes the peg credible: earned NB outstanding may
 * never exceed `coverageMonths` of realized revenue.
 */
export function maxEarnedOutstanding(state: MonetaryState, policy: MonetaryPolicy): bigint {
  if (policy.coverageMonths <= 0) {
    return ZERO;
  }
  const months = BigInt(Math.floor(policy.coverageMonths));
  const fractional = policy.coverageMonths - Math.floor(policy.coverageMonths);
  const base = state.trailing30dRevenue * months;
  const extra = fractional > 0 ? (state.trailing30dRevenue * BigInt(Math.round(fractional * 100))) / 100n : ZERO;
  return base + extra;
}

export function earnedHeadroom(state: MonetaryState, policy: MonetaryPolicy): bigint {
  const cap = maxEarnedOutstanding(state, policy);
  const headroom = cap - state.earnedOutstanding;
  return headroom > ZERO ? headroom : ZERO;
}

/**
 * Decide how much of a reward can be minted right now. Never throws for a
 * policy limit: it returns what is actually allowed so callers can scale the
 * reward instead of failing the user's action.
 */
export function decideIssuance(
  state: MonetaryState,
  policy: MonetaryPolicy,
  request: IssuanceRequest,
): IssuanceDecision {
  if (!isEarnSource(request.source)) {
    return { allowed: false, allowedAmount: ZERO, reason: "UNKNOWN_SOURCE" };
  }
  if (request.amount <= ZERO) {
    return { allowed: false, allowedAmount: ZERO, reason: "INVALID_AMOUNT" };
  }

  const perUserLeft = policy.perUserDailyCap - request.issuedToUserToday;
  if (perUserLeft <= ZERO) {
    return { allowed: false, allowedAmount: ZERO, reason: "PER_USER_CAP" };
  }
  const dailyLeft = policy.dailyIssuanceCap - request.issuedToday;
  if (dailyLeft <= ZERO) {
    return { allowed: false, allowedAmount: ZERO, reason: "ISSUANCE_CAP" };
  }

  const headroom = earnedHeadroom(state, policy);
  if (headroom <= ZERO) {
    return { allowed: false, allowedAmount: ZERO, reason: "ISSUANCE_CAP" };
  }

  let amount = request.amount;
  if (amount > perUserLeft) {
    amount = perUserLeft;
  }
  if (amount > dailyLeft) {
    amount = dailyLeft;
  }
  if (amount > headroom) {
    amount = headroom;
  }

  return { allowed: amount > ZERO, allowedAmount: amount };
}

/** Mint earned NB ("mining"). Scales down at the cap; never depegs. */
export function issueEarned(
  state: MonetaryState,
  policy: MonetaryPolicy,
  request: IssuanceRequest,
): { state: MonetaryState; event: LedgerEvent; granted: bigint } {
  const decision = decideIssuance(state, policy, request);
  if (!decision.allowed) {
    throw new MonetaryError(
      decision.reason ?? "ISSUANCE_CAP",
      `Earned issuance refused: ${decision.reason ?? "ISSUANCE_CAP"}.`,
    );
  }

  const next: MonetaryState = {
    ...state,
    earnedOutstanding: state.earnedOutstanding + decision.allowedAmount,
    totalIssuedEarned: state.totalIssuedEarned + decision.allowedAmount,
  };

  return {
    state: next,
    granted: decision.allowedAmount,
    event: {
      kind: "ISSUE_EARNED",
      bucket: "EARNED",
      amount: decision.allowedAmount,
      reference: request.source,
      at: new Date().toISOString(),
    },
  };
}

/** Someone pays francs in. Cash and liability move together, 1:1. */
export function issuePurchased(
  state: MonetaryState,
  policy: MonetaryPolicy,
  amountRwf: bigint,
): { state: MonetaryState; event: LedgerEvent } {
  assertPositive(amountRwf);
  const amount = wholeRwfToNb(amountRwf);

  return {
    state: {
      ...state,
      float: state.float + amount,
      purchasedOutstanding: state.purchasedOutstanding + amount,
    },
    event: {
      kind: "ISSUE_PURCHASED",
      bucket: "PURCHASED",
      amount,
      at: new Date().toISOString(),
    },
  };
}

export interface RedemptionResult {
  state: MonetaryState;
  event?: LedgerEvent;
  /** True when the backing bucket is short. The user is queued, not depegged. */
  queued: boolean;
  /** Francs the user receives, net of the redemption fee. */
  payoutRwf?: bigint;
  feeRwf?: bigint;
}

/**
 * Redeem NB for francs. Purchased NB is paid from float, earned NB from the
 * revenue reserve. If a bucket is short we queue the request and change
 * nothing - a delayed payout is survivable, a broken peg is not.
 */
export function redeem(
  state: MonetaryState,
  policy: MonetaryPolicy,
  amount: bigint,
  bucket: NbBucket,
): RedemptionResult {
  assertPositive(amount);

  const outstanding = bucket === "PURCHASED" ? state.purchasedOutstanding : state.earnedOutstanding;
  if (amount > outstanding) {
    throw new MonetaryError("INVALID_AMOUNT", "Redemption exceeds outstanding balance.");
  }

  const backing = bucket === "PURCHASED" ? state.float : state.revenueReserve;
  if (backing < amount) {
    return { state, queued: true };
  }

  const fee = (amount * BigInt(policy.redemptionFeeBps)) / 10_000n;
  const payout = amount - fee;

  const next: MonetaryState =
    bucket === "PURCHASED"
      ? {
          ...state,
          float: state.float - amount,
          purchasedOutstanding: state.purchasedOutstanding - amount,
          totalRedeemed: state.totalRedeemed + payout,
        }
      : {
          ...state,
          revenueReserve: state.revenueReserve - amount,
          earnedOutstanding: state.earnedOutstanding - amount,
          totalRedeemed: state.totalRedeemed + payout,
        };

  return {
    state: next,
    queued: false,
    payoutRwf: nbToWholeRwf(payout),
    feeRwf: nbToWholeRwf(fee),
    event: {
      kind: "REDEEM",
      bucket,
      amount,
      at: new Date().toISOString(),
    },
  };
}

export interface SettlementResult {
  state: MonetaryState;
  events: LedgerEvent[];
  paid: bigint;
  fee: bigint;
  received: bigint;
}

/**
 * Pay a merchant. The platform fee is burned, which permanently reduces the
 * liability and improves coverage - revenue funds the reserve, the burn keeps
 * supply honest.
 */
export function settleMerchantPayment(
  state: MonetaryState,
  policy: MonetaryPolicy,
  amount: bigint,
): SettlementResult {
  assertPositive(amount);
  if (amount > state.earnedOutstanding) {
    throw new MonetaryError("INVALID_AMOUNT", "Payment exceeds circulating supply.");
  }

  const fee = (amount * BigInt(policy.platformFeeBps)) / 10_000n;
  const received = amount - fee;
  const now = new Date().toISOString();

  return {
    state: {
      ...state,
      earnedOutstanding: state.earnedOutstanding - amount,
      totalFeesBurned: state.totalFeesBurned + fee,
    },
    paid: amount,
    fee,
    received,
    events: [
      { kind: "SPEND", bucket: "EARNED", amount, at: now },
      { kind: "FEE_BURN", bucket: "EARNED", amount: fee, at: now },
    ],
  };
}

/** Lock the identity stake. Refundable, slashable. */
export function lockStake(
  state: MonetaryState,
  policy: MonetaryPolicy,
  amount: bigint,
): { state: MonetaryState; event: LedgerEvent } {
  assertPositive(amount);
  if (amount < policy.minStake) {
    throw new MonetaryError("STAKE_TOO_SMALL", "Stake below the activation minimum.");
  }
  if (amount > state.earnedOutstanding) {
    throw new MonetaryError("INVALID_AMOUNT", "Stake exceeds circulating balance.");
  }
  return {
    state: {
      ...state,
      earnedOutstanding: state.earnedOutstanding - amount,
      staked: state.staked + amount,
    },
    event: { kind: "STAKE_LOCK", bucket: "STAKED", amount, at: new Date().toISOString() },
  };
}

export function releaseStake(
  state: MonetaryState,
  amount: bigint,
): { state: MonetaryState; event: LedgerEvent } {
  assertPositive(amount);
  if (amount > state.staked) {
    throw new MonetaryError("INVALID_AMOUNT", "Release exceeds locked stake.");
  }
  return {
    state: {
      ...state,
      staked: state.staked - amount,
      earnedOutstanding: state.earnedOutstanding + amount,
    },
    event: { kind: "STAKE_RELEASE", bucket: "STAKED", amount, at: new Date().toISOString() },
  };
}

/** Proven fraud: the stake is destroyed, not transferred. */
export function slashStake(
  state: MonetaryState,
  amount: bigint,
): { state: MonetaryState; event: LedgerEvent } {
  assertPositive(amount);
  if (amount > state.staked) {
    throw new MonetaryError("INVALID_AMOUNT", "Slash exceeds locked stake.");
  }
  return {
    state: { ...state, staked: state.staked - amount, totalFeesBurned: state.totalFeesBurned + amount },
    event: { kind: "STAKE_SLASH", bucket: "STAKED", amount, at: new Date().toISOString() },
  };
}

export interface Solvency {
  /** Cash backing / total liability. 1.00 means fully covered. */
  ratio: number;
  fullyCovered: boolean;
  floatCovered: boolean;
  reserveCovered: boolean;
  earnedCoverageMonths: number;
  shortfall: bigint;
}

export function solvency(state: MonetaryState, policy: MonetaryPolicy): Solvency {
  const liability = state.purchasedOutstanding + state.earnedOutstanding + state.staked;
  const assets = state.float + state.revenueReserve;
  const shortfall = liability > assets ? liability - assets : ZERO;
  const ratio = liability === ZERO ? 1 : Number(assets) / Number(liability);
  const earnedCoverageMonths =
    state.trailing30dRevenue === ZERO ? 0 : Number(state.earnedOutstanding) / Number(state.trailing30dRevenue);

  return {
    ratio,
    fullyCovered: assets >= liability,
    floatCovered: state.float >= state.purchasedOutstanding,
    reserveCovered: state.revenueReserve >= state.earnedOutstanding,
    earnedCoverageMonths,
    shortfall,
  };
}

/**
 * Zero-cost chain integrity.
 *
 * We do not need a token contract or gas to get the property that matters
 * (history cannot be quietly rewritten). Each day we hash the day's ledger
 * events into one root and anchor it with OpenTimestamps. Anyone can later
 * prove a balance existed at a point in time, for the price of nothing.
 */
export function anchorRoot(entryHashes: readonly string[]): string {
  if (entryHashes.length === 0) {
    return createHash("sha256").update("empty").digest("hex");
  }
  let level = entryHashes.map((hash) => createHash("sha256").update(hash, "utf8").digest("hex"));
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i] as string;
      const right = level[i + 1] ?? left;
      next.push(createHash("sha256").update(left + right, "utf8").digest("hex"));
    }
    level = next;
  }
  return level[0] as string;
}

export interface AnchorManifest {
  date: string;
  count: number;
  root: string;
  algorithm: "sha256-merkle";
}

export function anchorManifest(entryHashes: readonly string[], date: string): AnchorManifest {
  return { date, count: entryHashes.length, root: anchorRoot(entryHashes), algorithm: "sha256-merkle" };
}

/**
 * Default reward schedule, denominated in NB. Tune with the founder; the
 * engine only cares that every reward has a named piece of work behind it.
 */
export const EARN_RULES: Record<Exclude<NbSource, "PURCHASE">, bigint> = {
  EARN_VERIFICATION: 5n * NB_MINOR_PER_UNIT,
  EARN_MODERATION: 1n * NB_MINOR_PER_UNIT,
  EARN_REFERRAL: 10n * NB_MINOR_PER_UNIT,
  EARN_ANSWER: 2n * NB_MINOR_PER_UNIT,
  EARN_SERVICE: 15n * NB_MINOR_PER_UNIT,
  EARN_CONTENT: 1n * NB_MINOR_PER_UNIT,
};

/** Healthy starting policy for the Rwanda pilot. */
export const PILOT_POLICY: MonetaryPolicy = {
  currency: "RWF",
  peg: 1,
  coverageMonths: 6,
  dailyIssuanceCap: 2_000n * NB_MINOR_PER_UNIT,
  perUserDailyCap: 50n * NB_MINOR_PER_UNIT,
  minStake: 500n * NB_MINOR_PER_UNIT,
  platformFeeBps: 10,
  redemptionFeeBps: 50,
};
