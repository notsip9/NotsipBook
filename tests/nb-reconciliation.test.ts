import assert from "node:assert/strict";
import test from "node:test";

import {
  NB_MINOR_PER_UNIT,
  PILOT_POLICY,
  anchorManifest,
  anchorRoot,
  decideIssuance,
  earnedHeadroom,
  earningEventLeaf,
  formatNb,
  issueEarned,
  issuePurchased,
  lockStake,
  merkleProof,
  planBucketDebit,
  redeem,
  redemptionFeeMinor,
  releaseStake,
  slashStake,
  solvency,
  verifyMerkleProof,
  type MonetaryState,
} from "../wallet-service/src/lib/nb-monetary";
import {
  OTS_HEADER_MAGIC,
  OTS_MEDIA_TYPE,
  createDetachedTimestamp,
  detachedFileDigest,
  isOpenTimestampsReceiptForDigest,
  openTimestampsCalendars,
  wrapDetachedTimestamp,
} from "../wallet-service/src/lib/nb-ots";
import {
  applyTransferFeeToState,
  planTransferDebits,
  quoteTransferFee,
} from "../wallet-service/src/lib/nb-fees";

const nb = (units: number) => BigInt(units) * NB_MINOR_PER_UNIT;
const rwf = (units: number) => nb(units);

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

type Buckets = { earned: bigint; purchased: bigint };

/**
 * Pure reconciliation harness: applies the monetary core's transitions to a
 * set of per-user buckets and checks that treasury totals always equal the sum
 * of what users actually hold. Mirrors the persistence rules in
 * `nb-treasury.ts` without needing a database.
 */
class LedgerSim {
  state: MonetaryState;
  buckets = new Map<string, Buckets>();
  staked = new Map<string, bigint>();
  queuedAttempts = 0;

  constructor(state: MonetaryState = emptyState()) {
    this.state = state;
  }

  user(userId: string): Buckets {
    let buckets = this.buckets.get(userId);
    if (!buckets) {
      buckets = { earned: 0n, purchased: 0n };
      this.buckets.set(userId, buckets);
    }
    return buckets;
  }

  purchase(userId: string, amountRwf: bigint) {
    const result = issuePurchased(this.state, PILOT_POLICY, amountRwf);
    this.state = result.state;
    this.user(userId).purchased += rwf(Number(amountRwf));
  }

  earn(userId: string, amount: bigint, extra: { issuedToUserToday?: bigint; issuedToday?: bigint } = {}) {
    const result = issueEarned(this.state, PILOT_POLICY, {
      source: "EARN_VERIFICATION",
      amount,
      issuedToUserToday: extra.issuedToUserToday ?? 0n,
      issuedToday: extra.issuedToday ?? 0n,
    });
    this.state = result.state;
    this.user(userId).earned += result.granted;
    return result.granted;
  }

  /** Earn over several days, respecting the 50 NB/day per-account cap. */
  earnAcrossDays(userId: string, amount: bigint) {
    let remaining = amount;
    let total = 0n;
    while (remaining > 0n) {
      const chunk = remaining > nb(50) ? nb(50) : remaining;
      total += this.earn(userId, chunk);
      remaining -= chunk;
    }
    return total;
  }

  transfer(from: string, to: string, amount: bigint) {
    const quote = quoteTransferFee(amount);
    const sender = this.user(from);
    const recipient = this.user(to);
    const debits = planTransferDebits(amount, quote.feeMinor, sender.earned, sender.purchased);
    sender.earned -= debits.amount.earned + debits.fee.earned;
    sender.purchased -= debits.amount.purchased + debits.fee.purchased;
    recipient.earned += debits.amount.earned;
    recipient.purchased += debits.amount.purchased;
    // The amount only moves between users; the fee is retired from
    // circulation and realized as revenue, moving purchased backing to the
    // revenue reserve so float still equals purchased outstanding.
    this.state = applyTransferFeeToState(this.state, debits.fee.earned, debits.fee.purchased);
    this.recordRevenue(quote.feeMinor);
    return quote;
  }

  lockStake(userId: string, amount: bigint) {
    const result = lockStake(this.state, PILOT_POLICY, amount);
    this.state = result.state;
    this.user(userId).earned -= amount;
    this.staked.set(userId, (this.staked.get(userId) ?? 0n) + amount);
  }

  releaseStake(userId: string) {
    const amount = this.staked.get(userId) ?? 0n;
    const result = releaseStake(this.state, amount);
    this.state = result.state;
    this.user(userId).earned += amount;
    this.staked.set(userId, 0n);
  }

  slashStake(userId: string) {
    const amount = this.staked.get(userId) ?? 0n;
    const result = slashStake(this.state, amount);
    this.state = result.state;
    this.staked.set(userId, 0n);
  }

  /** Mirrors `attemptRedemption`: both bucket legs must clear or nothing moves. */
  redeem(userId: string, amount: bigint) {
    const buckets = this.user(userId);
    const split = planBucketDebit(amount, buckets.earned, buckets.purchased);
    let nextState = this.state;
    let feeMinor = 0n;
    if (split.earned > 0n) {
      const earnedLeg = redeem(nextState, PILOT_POLICY, split.earned, "EARNED");
      if (earnedLeg.queued) {
        this.queuedAttempts += 1;
        return { queued: true as const, state: this.state, buckets: { ...buckets } };
      }
      nextState = earnedLeg.state;
      feeMinor += earnedLeg.feeMinor ?? 0n;
    }
    if (split.purchased > 0n) {
      const purchasedLeg = redeem(nextState, PILOT_POLICY, split.purchased, "PURCHASED");
      if (purchasedLeg.queued) {
        this.queuedAttempts += 1;
        return { queued: true as const, state: this.state, buckets: { ...buckets } };
      }
      nextState = purchasedLeg.state;
      feeMinor += purchasedLeg.feeMinor ?? 0n;
    }

    this.state = nextState;
    buckets.earned -= split.earned;
    buckets.purchased -= split.purchased;
    return { queued: false as const, state: this.state, feeMinor, buckets: { ...buckets } };
  }

  /** Reserve funding is a balance-sheet allocation, never revenue. */
  fundReserve(amount: bigint) {
    this.state = { ...this.state, revenueReserve: this.state.revenueReserve + amount };
  }

  /** Record realized revenue (e.g. a retained fee). */
  recordRevenue(amount: bigint) {
    this.state = { ...this.state, trailing30dRevenue: this.state.trailing30dRevenue + amount };
  }

  assertReconciled(context: string, options: { allowShortfall?: boolean } = {}) {
    let earnedTotal = 0n;
    let purchasedTotal = 0n;
    let stakedTotal = 0n;
    for (const buckets of this.buckets.values()) {
      assert.ok(buckets.earned >= 0n, `${context}: negative earned bucket`);
      assert.ok(buckets.purchased >= 0n, `${context}: negative purchased bucket`);
      earnedTotal += buckets.earned;
      purchasedTotal += buckets.purchased;
    }
    for (const amount of this.staked.values()) {
      assert.ok(amount >= 0n, `${context}: negative stake`);
      stakedTotal += amount;
    }

    assert.equal(earnedTotal, this.state.earnedOutstanding, `${context}: earned buckets vs treasury`);
    assert.equal(purchasedTotal, this.state.purchasedOutstanding, `${context}: purchased buckets vs treasury`);
    assert.equal(stakedTotal, this.state.staked, `${context}: stakes vs treasury`);
    assert.equal(this.state.float, this.state.purchasedOutstanding, `${context}: float must equal purchased liability`);
    assert.ok(this.state.float >= 0n, `${context}: negative float`);
    assert.ok(this.state.revenueReserve >= 0n, `${context}: negative reserve`);

    const report = solvency(this.state, PILOT_POLICY);
    assert.equal(report.floatCovered, true, `${context}: float coverage`);
    if (!options.allowShortfall) {
      assert.equal(report.fullyCovered, true, `${context}: overall solvency`);
    }
  }
}

test("purchased float, fee-charging bucket-preserving transfers, and purchases reconcile", () => {
  const sim = new LedgerSim();
  sim.assertReconciled("genesis");

  sim.purchase("alice", 1_000n);
  sim.assertReconciled("after alice purchase");
  assert.equal(sim.state.float, rwf(1_000));
  assert.equal(sim.state.purchasedOutstanding, rwf(1_000));

  // P2P send keeps the recipient whole; the sender pays the published 10 NB
  // fee on top (300 NB sits in the 1–1,000 NB band).
  const quote = sim.transfer("alice", "bob", nb(300));
  assert.equal(quote.feeMinor, nb(10));
  assert.equal(quote.totalDebitMinor, nb(310));
  assert.deepEqual(sim.user("alice"), { earned: 0n, purchased: nb(690) });
  assert.deepEqual(sim.user("bob"), { earned: 0n, purchased: nb(300) });
  assert.equal(sim.state.purchasedOutstanding, nb(990), "10 NB fee retired from circulation");
  assert.equal(sim.state.float, nb(990), "matching cash moved from float to revenue reserve");
  assert.equal(sim.state.revenueReserve, nb(10));
  assert.equal(sim.state.trailing30dRevenue, nb(10));
  assert.equal(sim.state.totalFeesBurned, nb(10));
  sim.assertReconciled("after p2p transfer with fee");

  // A second purchase by bob stacks on top of his received purchased bucket.
  sim.purchase("bob", 250n);
  assert.deepEqual(sim.user("bob"), { earned: 0n, purchased: nb(550) });
  sim.assertReconciled("after bob purchase");
});

test("transfer fees spend earned first, keep recipient amount whole, and reconcile", () => {
  const sim = new LedgerSim(
    emptyState({ trailing30dRevenue: rwf(1_000), revenueReserve: rwf(1_000) }),
  );
  sim.purchase("alice", 1_000n);
  sim.earnAcrossDays("alice", nb(100));
  sim.assertReconciled("before fee transfer");

  const quote = sim.transfer("alice", "bob", nb(50));
  assert.equal(quote.feeMinor, nb(10));
  // Amount (50) and fee (10) both come from earned first: alice keeps 40 earned.
  assert.deepEqual(sim.user("alice"), { earned: nb(40), purchased: nb(1_000) });
  assert.deepEqual(sim.user("bob"), { earned: nb(50), purchased: 0n });
  assert.equal(sim.state.earnedOutstanding, nb(90));
  assert.equal(sim.state.purchasedOutstanding, nb(1_000));
  assert.equal(sim.state.float, nb(1_000));
  assert.equal(sim.state.trailing30dRevenue, rwf(1_000) + nb(10));
  sim.assertReconciled("after mixed fee transfer");
});

test("earned issuance needs realized revenue coverage; reserve funding is not revenue", () => {
  const sim = new LedgerSim();

  // At launch: zero revenue => zero earned headroom, even if cash is moved into
  // the reserve. Reserve funding is an allocation, not revenue.
  sim.fundReserve(rwf(10_000));
  assert.equal(earnedHeadroom(sim.state, PILOT_POLICY), 0n);
  const refused = decideIssuance(sim.state, PILOT_POLICY, {
    source: "EARN_VERIFICATION",
    amount: nb(5),
    issuedToUserToday: 0n,
    issuedToday: 0n,
  });
  assert.equal(refused.allowed, false);
  assert.equal(refused.reason, "ISSUANCE_CAP");
  sim.assertReconciled("reserve funded, no revenue");

  // 1,000 RWF trailing revenue -> 6,000 NB earned coverage ceiling.
  sim.recordRevenue(rwf(1_000));
  assert.equal(earnedHeadroom(sim.state, PILOT_POLICY), nb(6_000));

  // A verification reward is 5 NB; the reserve already covers it.
  const granted = sim.earn("alice", nb(5));
  assert.equal(granted, nb(5));
  assert.equal(sim.user("alice").earned, nb(5));
  assert.equal(sim.state.totalIssuedEarned, nb(5));
  sim.assertReconciled("after verification reward");

  // A single account can earn at most 50 NB/day: a 100 NB request is scaled to 50.
  const bobGranted = sim.earn("bob", nb(100));
  assert.equal(bobGranted, nb(50));
  assert.equal(sim.state.earnedOutstanding, nb(55));

  // The platform daily cap is 2,000 NB: the remaining 1,945 NB is paid out at
  // 50 NB per account, with the last account scaled down to 45 NB.
  for (let i = 0; i < 38; i += 1) {
    const issuedToday = nb(55 + i * 50);
    const grantedToday = sim.earn(`worker-${i}`, nb(50), { issuedToday });
    assert.equal(grantedToday, nb(50));
  }
  const lastGranted = sim.earn("worker-last", nb(50), { issuedToday: nb(1955) });
  assert.equal(lastGranted, nb(45));
  assert.equal(sim.state.earnedOutstanding, nb(2_000));
  const dailyCapReached = decideIssuance(sim.state, PILOT_POLICY, {
    source: "EARN_VERIFICATION",
    amount: nb(1),
    issuedToUserToday: 0n,
    issuedToday: nb(2_000),
  });
  assert.equal(dailyCapReached.allowed, false);
  assert.equal(dailyCapReached.reason, "ISSUANCE_CAP");
  sim.assertReconciled("at daily issuance cap");

  // If earned liability already sits at 6x trailing revenue, headroom is zero
  // even on a fresh day with the daily cap untouched.
  const atCoverageCap = emptyState({
    trailing30dRevenue: rwf(1_000),
    revenueReserve: rwf(6_000),
    earnedOutstanding: nb(6_000),
  });
  assert.equal(earnedHeadroom(atCoverageCap, PILOT_POLICY), 0n);
  const coverageRefused = decideIssuance(atCoverageCap, PILOT_POLICY, {
    source: "EARN_SERVICE",
    amount: nb(15),
    issuedToUserToday: 0n,
    issuedToday: 0n,
  });
  assert.equal(coverageRefused.allowed, false);
  assert.equal(coverageRefused.reason, "ISSUANCE_CAP");
});

test("activation stake lock, release, and slash reconcile with buckets", () => {
  const sim = new LedgerSim(emptyState({ trailing30dRevenue: rwf(1_000), revenueReserve: rwf(1_000) }));
  sim.earnAcrossDays("alice", nb(600));
  sim.assertReconciled("before stake");

  sim.lockStake("alice", nb(500));
  assert.equal(sim.state.staked, nb(500));
  assert.equal(sim.state.earnedOutstanding, nb(100));
  assert.deepEqual(sim.user("alice"), { earned: nb(100), purchased: 0n });
  sim.assertReconciled("after stake lock");

  sim.releaseStake("alice");
  assert.equal(sim.state.staked, 0n);
  assert.equal(sim.state.earnedOutstanding, nb(600));
  assert.equal(sim.user("alice").earned, nb(600));
  sim.assertReconciled("after stake release");

  sim.lockStake("alice", nb(500));
  sim.slashStake("alice");
  assert.equal(sim.state.staked, 0n);
  assert.equal(sim.state.earnedOutstanding, nb(100), "slashed stake is not reissued");
  assert.equal(sim.state.totalFeesBurned, nb(500));
  assert.equal(sim.user("alice").earned, nb(100));
  sim.assertReconciled("after slash");
});

test("mixed-bucket redemption: earned first, then purchased, with fees retained", () => {
  const sim = new LedgerSim(emptyState({ trailing30dRevenue: rwf(1_000), revenueReserve: rwf(1_000) }));
  sim.purchase("alice", 1_000n);
  sim.earnAcrossDays("alice", nb(500));
  assert.deepEqual(sim.user("alice"), { earned: nb(500), purchased: nb(1_000) });
  sim.assertReconciled("before redemption");

  // Redeem 600 NB: 500 from earned + 100 from purchased.
  // Fee rounding: 50 bps of 500 = 2.5 RWF -> 2 RWF; of 100 = 0.5 RWF -> 0 RWF.
  assert.equal(redemptionFeeMinor(nb(500), PILOT_POLICY), rwf(2));
  assert.equal(redemptionFeeMinor(nb(100), PILOT_POLICY), 0n);

  const result = sim.redeem("alice", nb(600));
  assert.equal(result.queued, false);
  assert.equal(result.feeMinor, rwf(2));
  assert.deepEqual(result.buckets, { earned: 0n, purchased: nb(900) });

  // Earned leg: reserve 1000 - payout 498 = 502. Purchased leg: float 1000 - 100 = 900,
  // zero fee moved to reserve. Earned outstanding 0, purchased outstanding 900.
  assert.equal(sim.state.float, rwf(900));
  assert.equal(sim.state.purchasedOutstanding, rwf(900));
  assert.equal(sim.state.earnedOutstanding, 0n);
  assert.equal(sim.state.revenueReserve, rwf(502));
  assert.equal(sim.state.totalRedeemed, rwf(498 + 100));
  sim.assertReconciled("after mixed redemption");
});

test("a thin reserve queues the whole redemption and changes nothing until funded", () => {
  const sim = new LedgerSim(emptyState({ trailing30dRevenue: rwf(1_000), revenueReserve: rwf(100) }));
  sim.purchase("alice", 1_000n);
  sim.earnAcrossDays("alice", nb(500));
  const snapshot = { state: sim.state, buckets: { ...sim.user("alice") } };

  const queued = sim.redeem("alice", nb(600));
  assert.equal(queued.queued, true);
  assert.equal(sim.queuedAttempts, 1);
  assert.deepEqual(sim.state, snapshot.state, "queued redemption must not touch treasury state");
  assert.deepEqual(sim.user("alice"), snapshot.buckets, "queued redemption must not touch buckets");
  assert.equal(formatNb(sim.user("alice").earned), "500.00");
  sim.assertReconciled("after queued redemption", { allowShortfall: true });

  // Operations funds the reserve by 400 RWF; the queued request can now be approved.
  sim.fundReserve(rwf(400));
  assert.equal(sim.state.trailing30dRevenue, rwf(1_000), "reserve funding must not count as revenue");
  const approved = sim.redeem("alice", nb(600));
  assert.equal(approved.queued, false);
  assert.equal(sim.state.revenueReserve, rwf(2), "100 + 400 - 498 payout = 2 RWF fee retained");
  assert.equal(sim.state.float, rwf(900));
  assert.deepEqual(approved.buckets, { earned: 0n, purchased: nb(900) });
  sim.assertReconciled("after queue approval");
});

test("earning event leaves rebuild the daily manifest root and inclusion proof", () => {
  const events = [
    { id: "evt-1", userId: "alice", source: "EARN_VERIFICATION", amountGrantedMinor: nb(5), createdAt: new Date("2026-12-20T09:00:00Z") },
    { id: "evt-2", userId: "bob", source: "EARN_MODERATION", amountGrantedMinor: nb(1), createdAt: new Date("2026-12-20T09:05:00Z") },
    { id: "evt-3", userId: "alice", source: "EARN_REFERRAL", amountGrantedMinor: nb(10), createdAt: new Date("2026-12-20T11:30:00Z") },
  ];
  const leaves = events.map((event) => earningEventLeaf(event));
  const manifest = anchorManifest(leaves, "2026-12-20");

  assert.equal(manifest.count, 3);
  assert.equal(manifest.root, anchorRoot(leaves));

  for (let index = 0; index < leaves.length; index += 1) {
    const proof = merkleProof(leaves, index);
    assert.equal(proof.root, manifest.root);
    assert.equal(proof.leaf, leaves[index]);
    assert.equal(verifyMerkleProof(proof), true);
  }

  // Changing any field of the preimage changes the leaf and invalidates the proof.
  const tampered = merkleProof(leaves, 0);
  tampered.leaf = earningEventLeaf({ ...events[0]!, amountGrantedMinor: nb(6) });
  assert.equal(verifyMerkleProof(tampered), false);
});

test("OpenTimestamps receipts wrap calendar replies as detached proofs for the root file", () => {
  const root = Buffer.from(anchorRoot(["a", "b", "c"]), "hex");
  const fileDigest = detachedFileDigest(root);
  assert.equal(fileDigest.length, 32);

  // Public calendars return a binary Timestamp sequence (not a full file), for
  // example starting with an APPEND operation tag 0xf0.
  const calendarReply = Buffer.from([0xf0, 0x08, 1, 2, 3, 4, 5, 6, 7, 8, 0x00, 0x00]);
  const proof = wrapDetachedTimestamp(fileDigest, calendarReply);

  assert.equal(proof.subarray(0, OTS_HEADER_MAGIC.length).equals(OTS_HEADER_MAGIC), true);
  assert.equal(proof[OTS_HEADER_MAGIC.length], 0x01, "format version");
  assert.equal(proof[OTS_HEADER_MAGIC.length + 1], 0x08, "sha256 file hash op");
  assert.equal(isOpenTimestampsReceiptForDigest(proof, fileDigest), true);
  assert.equal(isOpenTimestampsReceiptForDigest(proof, detachedFileDigest(Buffer.from("other"))), false);
  assert.equal(isOpenTimestampsReceiptForDigest(Buffer.from("not an ots proof"), fileDigest), false);
  assert.throws(() => wrapDetachedTimestamp(fileDigest, Buffer.from("<html>error</html>")), /invalid timestamp/);
});

test("OpenTimestamps creation skips invalid calendar replies and accepts the first good one", async () => {
  const root = Buffer.from(anchorRoot(["x", "y"]), "hex");
  const fileDigest = detachedFileDigest(root);
  const seen: string[] = [];
  const result = await createDetachedTimestamp(
    root,
    ["https://bad.example", "https://good.example", "https://never.example"],
    async (calendar, digest) => {
      seen.push(calendar);
      assert.equal(digest.equals(fileDigest), true, "calendar receives sha256(root bytes)");
      if (calendar.includes("bad")) {
        return Buffer.from("<html>503</html>");
      }
      return Buffer.from([0xf0, 0x08, 9, 8, 7, 6, 5, 4, 3, 2, 0x00, 0x00]);
    },
  );
  assert.deepEqual(seen, ["https://bad.example", "https://good.example"]);
  assert.ok(result);
  assert.equal(result.calendar, "https://good.example");
  assert.equal(isOpenTimestampsReceiptForDigest(result.proof, fileDigest), true);
  assert.equal(openTimestampsCalendars().length >= 1, true);
  assert.equal(OTS_MEDIA_TYPE, "application/vnd.opentimestamps.v1");
});
