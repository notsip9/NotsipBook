import assert from "node:assert/strict";
import test from "node:test";

import {
  EARN_RULES,
  MonetaryError,
  NB_MINOR_PER_UNIT,
  PILOT_POLICY,
  anchorManifest,
  anchorRoot,
  decideIssuance,
  earnedHeadroom,
  formatNb,
  issueEarned,
  issuePurchased,
  lockStake,
  maxEarnedOutstanding,
  merkleProof,
  nbToWholeRwf,
  planBucketDebit,
  redeem,
  releaseStake,
  settleMerchantPayment,
  slashStake,
  solvency,
  verifyMerkleProof,
  wholeRwfToNb,
  type MonetaryState,
  type MonetaryPolicy,
} from "../wallet-service/src/lib/nb-monetary";

const nb = (units: number) => BigInt(units) * NB_MINOR_PER_UNIT;

function emptyState(overrides: Partial<MonetaryState> = {}): MonetaryState {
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

const request = (amount: bigint, extra: Partial<{ issuedToUserToday: bigint; issuedToday: bigint }> = {}) => ({
  source: "EARN_VERIFICATION" as const,
  amount,
  issuedToUserToday: extra.issuedToUserToday ?? 0n,
  issuedToday: extra.issuedToday ?? 0n,
});

test("the peg is exact and never fractional in francs", () => {
  assert.equal(nbToWholeRwf(wholeRwfToNb(1234n)), 1234n);
  assert.equal(formatNb(nb(12)), "12.00");
  assert.equal(formatNb(150n), "1.50");
  assert.equal(nbToWholeRwf(199n), 1n, "redemption never invents a franc");
});

test("a purchase is backed one for one by cash", () => {
  const { state } = issuePurchased(emptyState(), PILOT_POLICY, 5_000n);
  assert.equal(state.float, wholeRwfToNb(5_000n));
  assert.equal(state.purchasedOutstanding, wholeRwfToNb(5_000n));
  assert.equal(solvency(state, PILOT_POLICY).fullyCovered, true);
});

test("purchased NB redeems from float and charges the redemption fee", () => {
  const bought = issuePurchased(emptyState(), PILOT_POLICY, 1_000n);
  const result = redeem(bought.state, PILOT_POLICY, wholeRwfToNb(1_000n), "PURCHASED");

  assert.equal(result.queued, false);
  assert.equal(result.feeRwf, 5n, "50 bps of 1000");
  assert.equal(result.payoutRwf, 995n);
  assert.equal(result.feeMinor, nb(5));
  assert.equal(result.payoutMinor, nb(995));
  assert.equal(result.state.float, 0n, "float pays only the 995 cash payout");
  assert.equal(result.state.revenueReserve, nb(5), "retained fee backs earned NB");
  assert.equal(result.state.purchasedOutstanding, 0n);
});

test("earned issuance is capped by revenue coverage and scales down instead of failing", () => {
  // 100 RWF/month revenue, 6 months coverage => 600 NB of earned liability.
  const state = emptyState({ trailing30dRevenue: wholeRwfToNb(100n), earnedOutstanding: nb(590) });
  const decision = decideIssuance(state, PILOT_POLICY, request(nb(50)));

  assert.equal(decision.allowed, true);
  assert.equal(decision.allowedAmount, nb(10), "granted only the remaining headroom");
});

test("no headroom means no reward, and the engine says why", () => {
  const state = emptyState({ trailing30dRevenue: wholeRwfToNb(100n), earnedOutstanding: nb(600) });
  const decision = decideIssuance(state, PILOT_POLICY, request(nb(1)));

  assert.equal(decision.allowed, false);
  assert.equal(decision.allowedAmount, 0n);
  assert.equal(decision.reason, "ISSUANCE_CAP");
  assert.throws(() => issueEarned(state, PILOT_POLICY, request(nb(1))), MonetaryError);
});

test("per-user and daily caps both bind", () => {
  const rich = emptyState({ trailing30dRevenue: wholeRwfToNb(100_000n) });

  const perUser = decideIssuance(rich, PILOT_POLICY, request(nb(10), { issuedToUserToday: nb(45) }));
  assert.equal(perUser.allowedAmount, nb(5), "per-user cap is 50 NB/day");

  const daily = decideIssuance(rich, PILOT_POLICY, request(nb(10), { issuedToday: PILOT_POLICY.dailyIssuanceCap }));
  assert.equal(daily.allowed, false);
  assert.equal(daily.reason, "ISSUANCE_CAP");
});

test("earned NB redeems from the revenue reserve, not from customer float", () => {
  const state = emptyState({
    trailing30dRevenue: wholeRwfToNb(2_000n),
    earnedOutstanding: nb(1_000),
    revenueReserve: nb(1_000),
    float: nb(50),
  });

  const result = redeem(state, PILOT_POLICY, nb(1_000), "EARNED");
  assert.equal(result.queued, false);
  assert.equal(result.state.revenueReserve, nb(5), "995 of reserve leaves as payout, 5 fee stays");
  assert.equal(result.state.float, nb(50), "customer float untouched");
  assert.equal(result.state.earnedOutstanding, 0n);
});

test("redemptions are whole notsipbooks and fees round down to whole francs", () => {
  const state = emptyState({ purchasedOutstanding: nb(3), float: nb(3) });
  const result = redeem(state, PILOT_POLICY, nb(3), "PURCHASED");

  assert.equal(result.queued, false);
  assert.equal(result.feeMinor, 0n, "0.5% of 3 RWF is 0.015 RWF, rounded down to 0");
  assert.equal(result.payoutRwf, 3n);
  assert.throws(() => redeem(state, PILOT_POLICY, 150n, "PURCHASED"), /whole notsipbooks/);
});

test("a spend splits earned first and purchased second", () => {
  assert.deepEqual(planBucketDebit(nb(100), nb(40), nb(80)), { earned: nb(40), purchased: nb(60) });
  assert.deepEqual(planBucketDebit(nb(30), nb(40), nb(80)), { earned: nb(30), purchased: 0n });
  assert.deepEqual(planBucketDebit(nb(100), 0n, nb(180)), { earned: 0n, purchased: nb(100) });
  assert.throws(() => planBucketDebit(nb(100), nb(20), nb(70)), /Insufficient notsipbook balance/);
});

test("a thin reserve queues the payout instead of breaking the peg", () => {
  const state = emptyState({ earnedOutstanding: nb(100), revenueReserve: nb(40) });
  const result = redeem(state, PILOT_POLICY, nb(100), "EARNED");

  assert.equal(result.queued, true);
  assert.equal(result.state, state, "state is unchanged while queued");
});

test("merchant payment burns the fee and improves backing", () => {
  const before = emptyState({ earnedOutstanding: nb(10_000), revenueReserve: nb(4_000) });
  const settlement = settleMerchantPayment(before, PILOT_POLICY, nb(1_000));

  assert.equal(settlement.fee, nb(1), "10 bps of 1000");
  assert.equal(settlement.received, nb(999));
  assert.equal(settlement.state.earnedOutstanding, nb(9_000));
  assert.equal(settlement.state.totalFeesBurned, nb(1));

  const ratioBefore = solvency(before, PILOT_POLICY).ratio;
  const ratioAfter = solvency(settlement.state, PILOT_POLICY).ratio;
  assert.ok(ratioAfter > ratioBefore, "burning liability raises coverage");
});

test("stake locks, releases, and slashes without creating money", () => {
  const state = emptyState({ earnedOutstanding: nb(1_000) });
  const locked = lockStake(state, PILOT_POLICY, nb(500));
  assert.equal(locked.state.staked, nb(500));
  assert.equal(locked.state.earnedOutstanding, nb(500));

  const released = releaseStake(locked.state, nb(200));
  assert.equal(released.state.staked, nb(300));
  assert.equal(released.state.earnedOutstanding, nb(700));

  const slashed = slashStake(released.state, nb(300));
  assert.equal(slashed.state.staked, 0n);
  assert.equal(slashed.state.earnedOutstanding, nb(700), "slashed stake is destroyed, not reissued");
  assert.equal(slashed.state.totalFeesBurned, nb(300));

  assert.throws(() => lockStake(state, PILOT_POLICY, nb(10)), /below the activation minimum/);
});

test("solvency reports a shortfall honestly", () => {
  const state = emptyState({ float: nb(10), purchasedOutstanding: nb(100), earnedOutstanding: nb(50) });
  const report = solvency(state, PILOT_POLICY);

  assert.equal(report.fullyCovered, false);
  assert.equal(report.floatCovered, false);
  assert.equal(report.shortfall, nb(140));
  assert.ok(report.ratio < 1);
});

test("the anchor root is deterministic and order-sensitive", () => {
  const a = anchorRoot(["a", "b", "c"]);
  assert.equal(anchorRoot(["a", "b", "c"]), a);
  assert.notEqual(anchorRoot(["c", "b", "a"]), a);
  assert.equal(anchorRoot([]), anchorRoot([]));

  const manifest = anchorManifest(["a", "b", "c"], "2026-12-13");
  assert.deepEqual(Object.keys(manifest).sort(), ["algorithm", "count", "date", "root"]);
  assert.equal(manifest.count, 3);
});

test("every leaf has a verifiable inclusion proof", () => {
  const leaves = ["alpha", "beta", "gamma", "delta", "epsilon"];
  const root = anchorRoot(leaves);

  for (let index = 0; index < leaves.length; index += 1) {
    const proof = merkleProof(leaves, index);
    assert.equal(proof.root, root);
    assert.equal(verifyMerkleProof(proof), true, `proof for leaf ${index}`);
    assert.equal(proof.siblings.length, 3, "5 leaves => depth 3");
  }

  const tampered = merkleProof(leaves, 2);
  tampered.leaf = "tampered";
  assert.equal(verifyMerkleProof(tampered), false);
});

test("a thousand rewards can never push liability past the revenue cap", () => {
  let state = emptyState({ trailing30dRevenue: wholeRwfToNb(2_000n) });
  const cap = maxEarnedOutstanding(state, PILOT_POLICY);

  for (let i = 0; i < 1_000; i += 1) {
    const decision = decideIssuance(state, PILOT_POLICY, request(EARN_RULES.EARN_VERIFICATION));
    if (!decision.allowed) {
      break;
    }
    state = issueEarned(state, PILOT_POLICY, request(EARN_RULES.EARN_VERIFICATION)).state;
    assert.ok(state.earnedOutstanding <= cap, "cap held at every step");
  }

  assert.ok(state.earnedOutstanding > 0n);
  assert.ok(state.earnedOutstanding <= cap);
});

test("a growing platform stays solvent under the pilot policy", () => {
  let state = emptyState({ trailing30dRevenue: wholeRwfToNb(50_000n), revenueReserve: wholeRwfToNb(50_000n) });
  const policy: MonetaryPolicy = PILOT_POLICY;

  for (let month = 0; month < 24; month += 1) {
    // Revenue grows 20% a month; a quarter of it is moved to the redemption reserve.
    const revenue = state.trailing30dRevenue;
    const newRevenue = (revenue * 12n) / 10n;
    const reserveTopUp = newRevenue / 4n;

    state = {
      ...state,
      trailing30dRevenue: newRevenue,
      revenueReserve: state.revenueReserve + reserveTopUp,
    };

    const headroom = earnedHeadroom(state, policy);
    const grant = headroom / 2n;
    if (grant > 0n) {
      state = issueEarned(state, policy, request(grant)).state;
    }

    assert.ok(
      state.earnedOutstanding <= maxEarnedOutstanding(state, policy),
      `coverage held in month ${month + 1}`,
    );
  }

  const report = solvency(state, policy);
  assert.equal(report.fullyCovered, true);
  assert.ok(report.earnedCoverageMonths <= policy.coverageMonths);
});
