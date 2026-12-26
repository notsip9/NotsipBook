/**
 * NotsipBooks transfer fees and fee allocation.
 *
 * The schedule mirrors MTN Rwanda's published fixed transfer bands, priced in
 * NB at half of the RWF band fee. The sender pays the published fee on top of
 * the amount; the recipient receives the full amount. There are no hidden
 * charges, no percentage surprises, and every fee is split by the same
 * disclosed allocation rule:
 *
 *   40% operations · 30% community · 20% owner · 10% game bankroll
 *
 * Allocation amounts are exact minor-unit integers; any rounding remainder
 * goes to the game bankroll so the four buckets always sum to the fee.
 */

import {
  MonetaryError,
  NB_MINOR_PER_UNIT,
  planBucketDebit,
  type MonetaryState,
} from "./nb-monetary";

export const NB_TRANSFER_MIN_MINOR = 1n * NB_MINOR_PER_UNIT;
export const NB_TRANSFER_MAX_MINOR = 2_000_000n * NB_MINOR_PER_UNIT;

export interface TransferFeeTier {
  minMinor: bigint;
  maxMinor: bigint;
  feeMinor: bigint;
}

/** Fixed fee bands for peer-to-peer and chat sends. */
export const TRANSFER_FEE_TIERS: readonly TransferFeeTier[] = [
  { minMinor: 1n * NB_MINOR_PER_UNIT, maxMinor: 1_000n * NB_MINOR_PER_UNIT, feeMinor: 10n * NB_MINOR_PER_UNIT },
  { minMinor: 1_000n * NB_MINOR_PER_UNIT + 1n, maxMinor: 10_000n * NB_MINOR_PER_UNIT, feeMinor: 50n * NB_MINOR_PER_UNIT },
  { minMinor: 10_000n * NB_MINOR_PER_UNIT + 1n, maxMinor: 150_000n * NB_MINOR_PER_UNIT, feeMinor: 125n * NB_MINOR_PER_UNIT },
  { minMinor: 150_000n * NB_MINOR_PER_UNIT + 1n, maxMinor: 2_000_000n * NB_MINOR_PER_UNIT, feeMinor: 750n * NB_MINOR_PER_UNIT },
];

export const FEE_ALLOCATION_BPS = {
  ops: 4_000,
  community: 3_000,
  owner: 2_000,
  gameBankroll: 1_000,
} as const;

export interface TransferFeeQuote {
  amountMinor: bigint;
  feeMinor: bigint;
  totalDebitMinor: bigint;
  tierIndex: number;
  tier: TransferFeeTier;
}

export function quoteTransferFee(amountMinor: bigint): TransferFeeQuote {
  if (amountMinor < NB_TRANSFER_MIN_MINOR) {
    throw new MonetaryError("INVALID_AMOUNT", "The minimum transfer amount is 1 NB.");
  }
  if (amountMinor > NB_TRANSFER_MAX_MINOR) {
    throw new MonetaryError("INVALID_AMOUNT", "The maximum transfer amount is 2,000,000 NB.");
  }
  const tierIndex = TRANSFER_FEE_TIERS.findIndex((tier) => amountMinor <= tier.maxMinor);
  const tier = TRANSFER_FEE_TIERS[tierIndex];
  if (!tier) {
    throw new MonetaryError("INVALID_AMOUNT", "Transfer amount is outside the published fee schedule.");
  }
  return {
    amountMinor,
    feeMinor: tier.feeMinor,
    totalDebitMinor: amountMinor + tier.feeMinor,
    tierIndex,
    tier,
  };
}

export interface FeeAllocation {
  totalMinor: bigint;
  opsMinor: bigint;
  communityMinor: bigint;
  ownerMinor: bigint;
  gameBankrollMinor: bigint;
}

export function splitFeeAllocation(feeMinor: bigint): FeeAllocation {
  if (feeMinor < 0n) {
    throw new MonetaryError("INVALID_AMOUNT", "Fee cannot be negative.");
  }
  const opsMinor = (feeMinor * BigInt(FEE_ALLOCATION_BPS.ops)) / 10_000n;
  const communityMinor = (feeMinor * BigInt(FEE_ALLOCATION_BPS.community)) / 10_000n;
  const ownerMinor = (feeMinor * BigInt(FEE_ALLOCATION_BPS.owner)) / 10_000n;
  const gameBankrollMinor = feeMinor - opsMinor - communityMinor - ownerMinor;
  return {
    totalMinor: feeMinor,
    opsMinor,
    communityMinor,
    ownerMinor,
    gameBankrollMinor,
  };
}

export interface TransferDebitPlan {
  amount: { earned: bigint; purchased: bigint };
  fee: { earned: bigint; purchased: bigint };
}

/**
 * Spend earned first, then purchased, for the amount and then for the fee on
 * top. The recipient's received amount keeps the same bucket composition as
 * the amount portion; the fee portion is retired from circulation.
 */
export function planTransferDebits(
  amountMinor: bigint,
  feeMinor: bigint,
  earnedAvailable: bigint,
  purchasedAvailable: bigint,
): TransferDebitPlan {
  const amount = planBucketDebit(amountMinor, earnedAvailable, purchasedAvailable);
  const earnedLeft = earnedAvailable - amount.earned;
  const purchasedLeft = purchasedAvailable - amount.purchased;
  if (earnedLeft + purchasedLeft < feeMinor) {
    throw new MonetaryError(
      "INVALID_AMOUNT",
      "Insufficient notsipbooks to cover the amount plus the transfer fee.",
    );
  }
  const fee = planBucketDebit(feeMinor, earnedLeft, purchasedLeft);
  return { amount, fee };
}

/**
 * Retire the fee from circulation and keep backing whole:
 *   - earned fee: earned liability falls, reserve stays backing the rest;
 *   - purchased fee: purchased liability falls and the matching cash moves
 *     from float into the revenue reserve, so float still equals purchased
 *     outstanding 1:1.
 * Total assets never change and the fee is realized platform revenue.
 */
export function applyTransferFeeToState(
  state: MonetaryState,
  feeEarnedMinor: bigint,
  feePurchasedMinor: bigint,
): MonetaryState {
  if (feeEarnedMinor < 0n || feePurchasedMinor < 0n) {
    throw new MonetaryError("INVALID_AMOUNT", "Fee portions cannot be negative.");
  }
  if (feeEarnedMinor > state.earnedOutstanding) {
    throw new MonetaryError("INVALID_AMOUNT", "Earned fee exceeds earned outstanding.");
  }
  if (feePurchasedMinor > state.purchasedOutstanding || feePurchasedMinor > state.float) {
    throw new MonetaryError("INVALID_AMOUNT", "Purchased fee exceeds purchased backing.");
  }
  const totalFee = feeEarnedMinor + feePurchasedMinor;
  return {
    ...state,
    earnedOutstanding: state.earnedOutstanding - feeEarnedMinor,
    purchasedOutstanding: state.purchasedOutstanding - feePurchasedMinor,
    float: state.float - feePurchasedMinor,
    revenueReserve: state.revenueReserve + feePurchasedMinor,
    totalFeesBurned: state.totalFeesBurned + totalFee,
  };
}
