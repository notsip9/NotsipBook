/**
 * NotsipBooks useful-work mining schedule.
 *
 * "Mining" here is useful work verified by the platform, not proof-of-work.
 * The daily base reward follows the disclosed declining schedule:
 *
 *   baseReward(day) = max(1 NB, 8 NB - day * 0.08 NB)
 *   reward           = min(25 NB, rewardPoolRemaining, baseReward(day))
 *
 * Every granted reward still needs a named work reference, is idempotent on
 * (user, source, workRef), and remains bounded by the revenue-coverage cap,
 * the platform daily issuance cap, and the per-user daily cap.
 */

import { NB_MINOR_PER_UNIT } from "./nb-monetary";

export const MINING_RULES = {
  /** Hard cap per reward. */
  maxRewardMinor: 25n * NB_MINOR_PER_UNIT,
  /** Day-one base reward, before decay. */
  baseRewardMinor: 8n * NB_MINOR_PER_UNIT,
  /** 0.08 NB = 8 minor units per day. */
  decayPerDayMinor: 8n,
  /** Always pay at least 1 NB when the pool can cover it. */
  minRewardMinor: 1n * NB_MINOR_PER_UNIT,
  /** Published per-member daily mining cap. */
  perUserDailyCapMinor: 25n * NB_MINOR_PER_UNIT,
} as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Day 1 is the UTC day the treasury/config was created. */
export function miningDayIndex(startedAt: Date, now: Date): number {
  const start = Date.UTC(startedAt.getUTCFullYear(), startedAt.getUTCMonth(), startedAt.getUTCDate());
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const elapsed = Math.floor((today - start) / MS_PER_DAY);
  return Math.max(1, elapsed + 1);
}

export function miningBaseRewardMinor(dayIndex: number): bigint {
  const day = BigInt(Math.max(1, Math.floor(dayIndex)));
  const decayed = MINING_RULES.baseRewardMinor - day * MINING_RULES.decayPerDayMinor;
  return decayed > MINING_RULES.minRewardMinor ? decayed : MINING_RULES.minRewardMinor;
}

export function miningRewardMinor(input: {
  dayIndex: number;
  poolRemainingMinor: bigint;
  maxRewardMinor?: bigint;
}): bigint {
  const maxRewardMinor = input.maxRewardMinor ?? MINING_RULES.maxRewardMinor;
  if (input.poolRemainingMinor <= 0n || maxRewardMinor <= 0n) {
    return 0n;
  }
  let reward = miningBaseRewardMinor(input.dayIndex);
  if (reward > maxRewardMinor) {
    reward = maxRewardMinor;
  }
  if (reward > input.poolRemainingMinor) {
    reward = input.poolRemainingMinor;
  }
  return reward > 0n ? reward : 0n;
}

export interface MiningReport {
  dayIndex: number;
  baseReward: bigint;
  poolRemainingMinor: bigint;
  rewardCap: bigint;
  formula: string;
  decayPerDay: bigint;
  minReward: bigint;
  maxReward: bigint;
  perUserDailyCap: bigint;
}
