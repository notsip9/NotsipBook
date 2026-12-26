import assert from "node:assert/strict";
import test from "node:test";

import {
  NB_MINOR_PER_UNIT,
  MonetaryError,
  PILOT_POLICY,
  formatNb,
  solvency,
  stressScenarios,
  type MonetaryState,
} from "../wallet-service/src/lib/nb-monetary";
import {
  FEE_ALLOCATION_BPS,
  NB_TRANSFER_MAX_MINOR,
  NB_TRANSFER_MIN_MINOR,
  TRANSFER_FEE_TIERS,
  applyTransferFeeToState,
  planTransferDebits,
  quoteTransferFee,
  splitFeeAllocation,
} from "../wallet-service/src/lib/nb-fees";
import {
  MINING_RULES,
  miningBaseRewardMinor,
  miningDayIndex,
  miningRewardMinor,
} from "../wallet-service/src/lib/nb-mining";

const nb = (units: number) => BigInt(units) * NB_MINOR_PER_UNIT;

function state(overrides: Partial<MonetaryState> = {}): MonetaryState {
  return {
    trailing30dRevenue: 0n,
    float: 0n,
    revenueReserve: 0n,
    purchasedOutstanding: 0n,
    earnedOutstanding: 0n,
    staked: 0n,
    totalIssuedEarned: 0n,
    totalRedeemed: 0n,
    totalFeesBurned: 0n,
    ...overrides,
  };
}

test("transfer fees follow the published fixed MTN-informed bands", () => {
  assert.deepEqual(
    TRANSFER_FEE_TIERS.map((tier) => [formatNb(tier.minMinor), formatNb(tier.maxMinor), formatNb(tier.feeMinor)]),
    [
      ["1.00", "1000.00", "10.00"],
      ["1000.01", "10000.00", "50.00"],
      ["10000.01", "150000.00", "125.00"],
      ["150000.01", "2000000.00", "750.00"],
    ],
  );

  assert.equal(quoteTransferFee(NB_TRANSFER_MIN_MINOR).feeMinor, nb(10));
  assert.equal(quoteTransferFee(nb(1_000)).feeMinor, nb(10));
  assert.equal(quoteTransferFee(nb(1_000) + 1n).feeMinor, nb(50));
  assert.equal(quoteTransferFee(nb(10_000)).feeMinor, nb(50));
  assert.equal(quoteTransferFee(nb(10_000) + 1n).feeMinor, nb(125));
  assert.equal(quoteTransferFee(nb(150_000)).feeMinor, nb(125));
  assert.equal(quoteTransferFee(nb(150_000) + 1n).feeMinor, nb(750));
  assert.equal(quoteTransferFee(NB_TRANSFER_MAX_MINOR).feeMinor, nb(750));

  const mid = quoteTransferFee(nb(500));
  assert.equal(mid.totalDebitMinor, nb(510));
  assert.equal(mid.tierIndex, 0);

  assert.throws(() => quoteTransferFee(NB_TRANSFER_MIN_MINOR - 1n), MonetaryError);
  assert.throws(() => quoteTransferFee(NB_TRANSFER_MAX_MINOR + 1n), MonetaryError);
});

test("every fee splits 40/30/20/10 exactly in minor units", () => {
  assert.deepEqual(FEE_ALLOCATION_BPS, {
    ops: 4_000,
    community: 3_000,
    owner: 2_000,
    gameBankroll: 1_000,
  });

  for (const feeMinor of [nb(10), nb(50), nb(125), nb(750), 7n, 101n]) {
    const split = splitFeeAllocation(feeMinor);
    assert.equal(
      split.opsMinor + split.communityMinor + split.ownerMinor + split.gameBankrollMinor,
      feeMinor,
      "allocation sums back to the fee",
    );
    assert.equal(split.totalMinor, feeMinor);
    assert.equal(split.gameBankrollMinor >= 0n, true);
  }

  const ten = splitFeeAllocation(nb(10));
  assert.equal(ten.opsMinor, nb(4));
  assert.equal(ten.communityMinor, nb(3));
  assert.equal(ten.ownerMinor, nb(2));
  assert.equal(ten.gameBankrollMinor, nb(1));

  const odd = splitFeeAllocation(7n);
  assert.deepEqual(odd, {
    totalMinor: 7n,
    opsMinor: 2n,
    communityMinor: 2n,
    ownerMinor: 1n,
    gameBankrollMinor: 2n,
  });
});

test("transfer debit plan preserves the received amount and charges the fee on top", () => {
  // Alice has 50 earned + 100 purchased = 150 NB and sends 120 NB (fee 10 NB).
  const plan = planTransferDebits(nb(120), nb(10), nb(50), nb(100));
  assert.deepEqual(plan.amount, { earned: nb(50), purchased: nb(70) });
  assert.deepEqual(plan.fee, { earned: 0n, purchased: nb(10) });
  assert.equal(plan.amount.earned + plan.amount.purchased, nb(120));
  assert.equal(plan.fee.earned + plan.fee.purchased, nb(10));

  assert.throws(() => planTransferDebits(nb(120), nb(10), nb(50), nb(69)), MonetaryError);
  assert.throws(() => planTransferDebits(nb(120), nb(10), 0n, nb(120)), MonetaryError);
});

test("retiring a fee keeps float and purchased outstanding equal and grows the reserve", () => {
  const before = state({
    float: nb(1_000),
    purchasedOutstanding: nb(1_000),
    revenueReserve: nb(500),
    earnedOutstanding: nb(500),
    trailing30dRevenue: nb(200),
  });
  const after = applyTransferFeeToState(before, nb(5), nb(5));
  assert.equal(after.float, nb(995));
  assert.equal(after.purchasedOutstanding, nb(995));
  assert.equal(after.revenueReserve, nb(505));
  assert.equal(after.earnedOutstanding, nb(495));
  assert.equal(after.totalFeesBurned, nb(10));
  assert.equal(solvency(after, PILOT_POLICY).fullyCovered, true);
  assert.equal(solvency(after, PILOT_POLICY).floatCovered, true);
  assert.equal(solvency(after, PILOT_POLICY).reserveCovered, true);
});

test("useful-work mining schedule declines from 8 NB toward a 1 NB floor and respects the pool", () => {
  const start = new Date("2026-12-20T10:00:00Z");
  assert.equal(miningDayIndex(start, new Date("2026-12-20T23:59:59Z")), 1);
  assert.equal(miningDayIndex(start, new Date("2026-12-21T00:00:00Z")), 2);
  assert.equal(miningDayIndex(start, new Date("2026-12-19T00:00:00Z")), 1);

  assert.equal(formatNb(miningBaseRewardMinor(1)), "7.92");
  assert.equal(formatNb(miningBaseRewardMinor(2)), "7.84");
  assert.equal(formatNb(miningBaseRewardMinor(87)), "1.04");
  assert.equal(formatNb(miningBaseRewardMinor(88)), "1.00");
  assert.equal(formatNb(miningBaseRewardMinor(10_000)), "1.00");
  assert.equal(MINING_RULES.maxRewardMinor, nb(25));
  assert.equal(MINING_RULES.perUserDailyCapMinor, nb(25));

  assert.equal(formatNb(miningRewardMinor({ dayIndex: 1, poolRemainingMinor: nb(100) })), "7.92");
  assert.equal(formatNb(miningRewardMinor({ dayIndex: 1, poolRemainingMinor: nb(3) })), "3.00");
  assert.equal(miningRewardMinor({ dayIndex: 1, poolRemainingMinor: 0n }), 0n);
  assert.equal(formatNb(miningRewardMinor({ dayIndex: 1, poolRemainingMinor: nb(100), maxRewardMinor: nb(5) })), "5.00");
});

test("public stress tests are deterministic and expose policy breaches honestly", () => {
  const healthy = state({
    float: nb(1_000),
    purchasedOutstanding: nb(1_000),
    revenueReserve: nb(500),
    earnedOutstanding: nb(500),
    trailing30dRevenue: nb(200),
  });
  const scenarios = stressScenarios(healthy, PILOT_POLICY);
  assert.deepEqual(
    scenarios.map((scenario) => scenario.key),
    ["baseline", "reserve_haircut_25", "revenue_drop_50", "mass_redemption_25", "all_earned_redeemed"],
  );
  const baseline = scenarios[0]!;
  assert.equal(baseline.fullyCovered, true);
  assert.equal(baseline.shortfallMinor, 0n);
  assert.equal(baseline.policyBreach, false);

  // A 25% reserve haircut leaves 1375 of assets (1000 float + 375 reserve)
  // against 1500 of liabilities.
  const haircut = scenarios[1]!;
  assert.equal(haircut.assetsMinor, nb(1_375));
  assert.equal(haircut.liabilitiesMinor, nb(1_500));
  assert.equal(haircut.fullyCovered, false);
  assert.equal(haircut.shortfallMinor, nb(125));

  // Earned outstanding 500 > 6 x (200/2 = 100) = 600? No: 500 <= 600, so
  // test a tighter case where the cap is breached after a revenue drop.
  assert.equal(scenarios[2]!.policyBreach, false);
  const tight = state({
    float: nb(1_000),
    purchasedOutstanding: nb(1_000),
    revenueReserve: nb(1_000),
    earnedOutstanding: nb(1_000),
    trailing30dRevenue: nb(200),
  });
  const tightScenarios = stressScenarios(tight, PILOT_POLICY);
  assert.equal(tightScenarios[2]!.policyBreach, true, "500 > 6 x 100");
  assert.equal(tightScenarios[2]!.earnedCoverageMonths, 10);
});
