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
export function issuePurchasedMinor(
  state: MonetaryState,
  policy: MonetaryPolicy,
  amountMinor: bigint,
): { state: MonetaryState; event: LedgerEvent } {
  assertPositive(amountMinor);
  return {
    state: {
      ...state,
      float: state.float + amountMinor,
      purchasedOutstanding: state.purchasedOutstanding + amountMinor,
    },
    event: {
      kind: "ISSUE_PURCHASED",
      bucket: "PURCHASED",
      amount: amountMinor,
      at: new Date().toISOString(),
    },
  };
}

/** Whole-franc convenience wrapper around `issuePurchasedMinor`. */
export function issuePurchased(
  state: MonetaryState,
  policy: MonetaryPolicy,
  amountRwf: bigint,
): { state: MonetaryState; event: LedgerEvent } {
  assertPositive(amountRwf);
  return issuePurchasedMinor(state, policy, wholeRwfToNb(amountRwf));
}

export interface RedemptionResult {
  state: MonetaryState;
  event?: LedgerEvent;
  /** True when the backing bucket is short. The user is queued, not depegged. */
  queued: boolean;
  /** Francs the user receives, net of the redemption fee. */
  payoutRwf?: bigint;
  feeRwf?: bigint;
  /** Same amounts in minor units, so callers never round twice. */
  payoutMinor?: bigint;
  feeMinor?: bigint;
}

/** Fee on a redemption, rounded down to whole francs. */
export function redemptionFeeMinor(amountMinor: bigint, policy: MonetaryPolicy): bigint {
  assertNonNegative(amountMinor);
  const raw = (amountMinor * BigInt(policy.redemptionFeeBps)) / 10_000n;
  return (raw / NB_MINOR_PER_UNIT) * NB_MINOR_PER_UNIT;
}

/**
 * Redeem NB for francs. Purchased NB is paid from float, earned NB from the
 * revenue reserve. If a bucket is short we queue the request and change
 * nothing - a delayed payout is survivable, a broken peg is not.
 *
 * The redemption fee is retained as realized revenue backing:
 *   - purchased: cash leaves float only for the payout; the fee is moved to
 *     `revenueReserve`, so assets and liabilities both fall honestly.
 *   - earned: cash leaves revenueReserve only for the payout; the fee stays
 *     in the reserve automatically.
 * Redemptions are whole NotsipBooks so francs always leave in whole units.
 */
export function redeem(
  state: MonetaryState,
  policy: MonetaryPolicy,
  amount: bigint,
  bucket: NbBucket,
  options?: { allowFractional?: boolean },
): RedemptionResult {
  assertPositive(amount);
  if (!options?.allowFractional && amount % NB_MINOR_PER_UNIT !== 0n) {
    throw new MonetaryError("INVALID_AMOUNT", "Redemption must be in whole notsipbooks.");
  }

  const outstanding = bucket === "PURCHASED" ? state.purchasedOutstanding : state.earnedOutstanding;
  if (amount > outstanding) {
    throw new MonetaryError("INVALID_AMOUNT", "Redemption exceeds outstanding balance.");
  }

  const backing = bucket === "PURCHASED" ? state.float : state.revenueReserve;
  if (backing < amount) {
    return { state, queued: true };
  }

  const feeMinor = redemptionFeeMinor(amount, policy);
  const payoutMinor = amount - feeMinor;

  const next: MonetaryState =
    bucket === "PURCHASED"
      ? {
          ...state,
          float: state.float - amount,
          revenueReserve: state.revenueReserve + feeMinor,
          purchasedOutstanding: state.purchasedOutstanding - amount,
          totalRedeemed: state.totalRedeemed + payoutMinor,
        }
      : {
          ...state,
          revenueReserve: state.revenueReserve - payoutMinor,
          earnedOutstanding: state.earnedOutstanding - amount,
          totalRedeemed: state.totalRedeemed + payoutMinor,
        };

  return {
    state: next,
    queued: false,
    payoutMinor,
    feeMinor,
    payoutRwf: nbToWholeRwf(payoutMinor),
    feeRwf: nbToWholeRwf(feeMinor),
    event: {
      kind: "REDEEM",
      bucket,
      amount,
      at: new Date().toISOString(),
    },
  };
}

export interface BucketSplit {
  earned: bigint;
  purchased: bigint;
}

/**
 * Split a spend across a wallet's two buckets. Earned NB is spent first so
 * purchased float stays untouched for as long as possible.
 */
export function planBucketDebit(
  amount: bigint,
  earnedAvailable: bigint,
  purchasedAvailable: bigint,
): BucketSplit {
  assertPositive(amount);
  const earnedAvail = earnedAvailable > ZERO ? earnedAvailable : ZERO;
  const purchasedAvail = purchasedAvailable > ZERO ? purchasedAvailable : ZERO;
  if (earnedAvail + purchasedAvail < amount) {
    throw new MonetaryError("INVALID_AMOUNT", "Insufficient notsipbook balance.");
  }
  const earned = amount <= earnedAvail ? amount : earnedAvail;
  return { earned, purchased: amount - earned };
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

export interface StressScenario {
  key: string;
  label: string;
  description: string;
  assetsMinor: bigint;
  liabilitiesMinor: bigint;
  coverageRatio: number;
  fullyCovered: boolean;
  shortfallMinor: bigint;
  earnedCoverageMonths: number;
  policyBreach: boolean;
}

function stressScenario(
  key: string,
  label: string,
  description: string,
  state: MonetaryState,
  options: { earnedCoverageMonths?: number; policyBreach?: boolean } = {},
): StressScenario {
  const liabilities = state.purchasedOutstanding + state.earnedOutstanding + state.staked;
  const assets = state.float + state.revenueReserve;
  const shortfall = liabilities > assets ? liabilities - assets : ZERO;
  const earnedCoverageMonths =
    options.earnedCoverageMonths ??
    (state.trailing30dRevenue === ZERO ? 0 : Number(state.earnedOutstanding) / Number(state.trailing30dRevenue));
  return {
    key,
    label,
    description,
    assetsMinor: assets,
    liabilitiesMinor: liabilities,
    coverageRatio: liabilities === ZERO ? 1 : Number(assets) / Number(liabilities),
    fullyCovered: assets >= liabilities,
    shortfallMinor: shortfall,
    earnedCoverageMonths,
    policyBreach: options.policyBreach ?? false,
  };
}

/**
 * Deterministic, public stress tests. These are accounting scenarios on the
 * current live treasury, not predictions: they show exactly where a shortfall
 * would appear if backing or revenue moved against the platform.
 */
export function stressScenarios(state: MonetaryState, policy: MonetaryPolicy): StressScenario[] {
  const baseline = stressScenario(
    "baseline",
    "Current ledger",
    "Live backing against every outstanding, staked and spendable notsipbook.",
    state,
  );

  const reserveHaircut = (state.revenueReserve * 75n) / 100n;
  const haircutState: MonetaryState = { ...state, revenueReserve: reserveHaircut };
  const reserveHaircutScenario = stressScenario(
    "reserve_haircut_25",
    "Revenue reserve haircut 25%",
    "What if one quarter of the realized-revenue reserve were lost or written off?",
    haircutState,
  );

  const halfRevenue: MonetaryState = {
    ...state,
    trailing30dRevenue: state.trailing30dRevenue / 2n,
  };
  const revenueCap = maxEarnedOutstanding(halfRevenue, policy);
  const revenueStress = stressScenario(
    "revenue_drop_50",
    "Trailing revenue falls 50%",
    "Earned liabilities stay the same while the revenue-coverage cap halves.",
    state,
    {
      earnedCoverageMonths:
        halfRevenue.trailing30dRevenue === ZERO
          ? 0
          : Number(state.earnedOutstanding) / Number(halfRevenue.trailing30dRevenue),
      policyBreach: state.earnedOutstanding > revenueCap,
    },
  );

  const redeemPurchasedQuarter = state.purchasedOutstanding / 4n;
  const redeemEarnedQuarter = state.earnedOutstanding / 4n;
  const redeemPurchased = redeemPurchasedQuarter < state.float ? redeemPurchasedQuarter : state.float;
  const redeemEarned = redeemEarnedQuarter < state.revenueReserve ? redeemEarnedQuarter : state.revenueReserve;
  const massRedemptionState: MonetaryState = {
    ...state,
    float: state.float - redeemPurchased,
    purchasedOutstanding: state.purchasedOutstanding - redeemPurchased,
    revenueReserve: state.revenueReserve - redeemEarned,
    earnedOutstanding: state.earnedOutstanding - redeemEarned,
  };
  const massRedemption = stressScenario(
    "mass_redemption_25",
    "25% of all NB redeemed at once",
    "A quarter of purchased and earned balances are redeemed from their backing buckets, up to available backing.",
    massRedemptionState,
  );

  const payoutEarned = state.earnedOutstanding;
  const allEarnedRedeemedState: MonetaryState = {
    ...state,
    revenueReserve:
      state.revenueReserve - (state.revenueReserve < payoutEarned ? state.revenueReserve : payoutEarned),
    earnedOutstanding: 0n,
  };
  const allEarnedRedeemed = stressScenario(
    "all_earned_redeemed",
    "All spendable earned NB redeemed",
    "Every earned notsipbook is redeemed from the revenue reserve; staked NB stays locked.",
    allEarnedRedeemedState,
  );

  return [baseline, reserveHaircutScenario, revenueStress, massRedemption, allEarnedRedeemed];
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
interface MerkleLevels {
  root: string;
  /** levels[0] are the hashed leaves; each next level is the parent level. */
  levels: string[][];
  /** For each level, which child position (LEFT/RIGHT) each node occupied. */
  positions: Array<Array<"LEFT" | "RIGHT">>;
}

function merkleLevels(entryHashes: readonly string[]): MerkleLevels {
  if (entryHashes.length === 0) {
    return { root: anchorRoot(entryHashes), levels: [[anchorRoot(entryHashes)]], positions: [] };
  }

  let level = entryHashes.map((hash) => createHash("sha256").update(hash, "utf8").digest("hex"));
  const levels: string[][] = [level];
  const positions: Array<Array<"LEFT" | "RIGHT">> = [level.map((_, index) => (index % 2 === 0 ? "LEFT" : "RIGHT"))];

  while (level.length > 1) {
    const next: string[] = [];
    const nextPositions: Array<"LEFT" | "RIGHT"> = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i] as string;
      const right = level[i + 1] ?? left;
      next.push(createHash("sha256").update(left + right, "utf8").digest("hex"));
      nextPositions.push(i / 2 % 2 === 0 ? "LEFT" : "RIGHT");
    }
    level = next;
    levels.push(level);
    positions.push(nextPositions);
  }

  return { root: level[0] as string, levels, positions };
}

/**
 * Canonical leaf digest for one earning event. `anchorDay` hashes every day's
 * events with this exact rule, and inclusion proofs rebuild the same leaves.
 */
export function earningEventLeaf(event: {
  id: string;
  userId: string;
  source: string;
  amountGrantedMinor: bigint;
  createdAt: Date;
}): string {
  return createHash("sha256")
    .update(
      `${event.id}:${event.userId}:${event.source}:${event.amountGrantedMinor}:${event.createdAt.toISOString()}`,
    )
    .digest("hex");
}

export function anchorRoot(entryHashes: readonly string[]): string {
  if (entryHashes.length === 0) {
    return createHash("sha256").update("empty").digest("hex");
  }
  return merkleLevels(entryHashes).root;
}

export interface MerkleProofSibling {
  hash: string;
  position: "LEFT" | "RIGHT";
}

export interface MerkleProof {
  algorithm: "sha256-merkle";
  index: number;
  leaf: string;
  leafHash: string;
  root: string;
  siblings: MerkleProofSibling[];
}

/** Build an inclusion proof for one entry hash in a day's Merkle tree. */
export function merkleProof(entryHashes: readonly string[], index: number): MerkleProof {
  if (!Number.isInteger(index) || index < 0 || index >= entryHashes.length) {
    throw new MonetaryError("INVALID_AMOUNT", "Merkle proof index is out of range.");
  }
  const tree = merkleLevels(entryHashes);
  const siblings: MerkleProofSibling[] = [];

  let currentIndex = index;
  for (let levelIndex = 0; levelIndex < tree.levels.length - 1; levelIndex += 1) {
    const level = tree.levels[levelIndex] as string[];
    const siblingIndex = currentIndex % 2 === 0 ? currentIndex + 1 : currentIndex - 1;
    const siblingHash = level[siblingIndex] ?? level[currentIndex]!;
    siblings.push({
      hash: siblingHash,
      position: currentIndex % 2 === 0 ? "RIGHT" : "LEFT",
    });
    currentIndex = Math.floor(currentIndex / 2);
  }

  return {
    algorithm: "sha256-merkle",
    index,
    leaf: entryHashes[index] as string,
    leafHash: tree.levels[0]![index] as string,
    root: tree.root,
    siblings,
  };
}

/** Recompute a root from a leaf and its inclusion proof. */
export function verifyMerkleProof(proof: MerkleProof): boolean {
  let current = createHash("sha256").update(proof.leaf, "utf8").digest("hex");
  for (const sibling of proof.siblings) {
    current =
      sibling.position === "RIGHT"
        ? createHash("sha256").update(current + sibling.hash, "utf8").digest("hex")
        : createHash("sha256").update(sibling.hash + current, "utf8").digest("hex");
  }
  return current === proof.root;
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
