import assert from "node:assert/strict";
import test from "node:test";

import {
  HANDLE_DOMAIN,
  adaptiveDifficulty,
  computeTrustScore,
  decideDeviceBinding,
  decideInviteGrant,
  deviceHash,
  formatHandle,
  issuePowChallenge,
  monthlyInviteAllowance,
  secretsMatch,
  slashForInviteFraud,
  solvePow,
  trustTier,
  validateHandle,
  verifyPow,
} from "../backend/src/lib/identity-trust";

const PEPPER = "a-32-character-device-pepper-000000";

test("device hash is stable, peppered and platform-scoped", () => {
  const device = { deviceSecret: "secret-secret-secret-1", platform: "IOS" as const };

  const first = deviceHash(device, PEPPER);
  assert.equal(first, deviceHash({ ...device }, PEPPER), "same device, same hash");
  assert.match(first, /^[0-9a-f]{64}$/, "sha256 hex");
  assert.notEqual(first, deviceHash({ ...device, platform: "ANDROID" }, PEPPER), "platform is scoped");
  assert.notEqual(first, deviceHash(device, "another-32-char-pepper-00000000"), "pepper matters");

  assert.throws(() => deviceHash(device, "short"), /at least 16 characters/);
  assert.throws(() => deviceHash({ ...device, deviceSecret: "tiny" }, PEPPER), /at least 16 characters/);
});

test("one device holds exactly one account", () => {
  assert.equal(decideDeviceBinding(null).allowed, true);

  const bound = decideDeviceBinding({ userId: "u1" });
  assert.equal(bound.allowed, false);
  assert.equal(bound.reason, "DEVICE_ALREADY_BOUND");
  assert.equal(bound.existingUserId, "u1", "we can send the user to their real account");

  const revoked = decideDeviceBinding({ userId: "u1", revokedAt: "2026-12-01T00:00:00Z" });
  assert.equal(revoked.allowed, false);
  assert.equal(revoked.reason, "DEVICE_REVOKED", "a revoked device does not become free real estate");
});

test("difficulty rises with signup pressure and is clamped", () => {
  assert.equal(adaptiveDifficulty(0), 16);
  assert.equal(adaptiveDifficulty(5), 16);
  assert.equal(adaptiveDifficulty(10), 17);
  assert.equal(adaptiveDifficulty(50), 25);
  assert.equal(adaptiveDifficulty(10_000), 26, "ceiling holds");
  assert.equal(adaptiveDifficulty(3, 20, 30), 20);
});

test("a solution verifies only for the challenge it was ground for", () => {
  const now = 1_800_000_000_000;
  const challenge = issuePowChallenge("pubkey-abc", 10, now);
  const solution = solvePow(challenge);
  assert.ok(solution, "difficulty 10 is trivially solvable");

  assert.equal(verifyPow(challenge, solution as string, now + 1_000), true);
  assert.equal(verifyPow(challenge, solution as string, now + 60 * 60 * 1000), false, "expired");
  assert.equal(verifyPow({ ...challenge, challenge: "notsip:other" }, solution as string, now), false);
  assert.equal(verifyPow(challenge, "definitely-wrong", now), false);
});

test("an absurd difficulty cannot be used to burn server CPU", () => {
  const now = 1_800_000_000_000;
  assert.equal(verifyPow(issuePowChallenge("k", 0, now), "x", now), false);
  assert.equal(verifyPow(issuePowChallenge("k", 65, now), "x", now), false);
});

test("invites are earned, not bought", () => {
  assert.equal(decideInviteGrant({ invitesUsedThisMonth: 0, monthlyInviteAllowance: 0, trustScore: 10, stakeMinor: 100_000n }).reason, "INVITER_UNTRUSTED");
  assert.equal(decideInviteGrant({ invitesUsedThisMonth: 0, monthlyInviteAllowance: 2, trustScore: 40, stakeMinor: 1n }).reason, "INVITER_STAKE_LOW");
  assert.equal(decideInviteGrant({ invitesUsedThisMonth: 2, monthlyInviteAllowance: 2, trustScore: 40, stakeMinor: 100_000n }).reason, "NO_INVITES_LEFT");
  assert.equal(decideInviteGrant({ invitesUsedThisMonth: 1, monthlyInviteAllowance: 2, trustScore: 40, stakeMinor: 100_000n }).allowed, true);

  assert.equal(monthlyInviteAllowance(0), 0);
  assert.equal(monthlyInviteAllowance(19), 0);
  assert.equal(monthlyInviteAllowance(20), 2);
  assert.equal(monthlyInviteAllowance(50), 5);
  assert.equal(monthlyInviteAllowance(500), 10, "allowance saturates");
});

test("inviter liability is bounded by what they put at risk", () => {
  const high = slashForInviteFraud({ accountStakeMinor: 50_000n, inviterAtRiskMinor: 12_000n, severity: "HIGH" });
  assert.equal(high.accountSlashMinor, 50_000n);
  assert.equal(high.inviterSlashMinor, 12_000n);
  assert.equal(high.inviterRemainingAtRisk, 0n);

  const low = slashForInviteFraud({ accountStakeMinor: 50_000n, inviterAtRiskMinor: 12_000n, severity: "LOW" });
  assert.equal(low.accountSlashMinor, 25_000n);
  assert.equal(low.inviterSlashMinor, 6_000n);
  assert.equal(low.inviterRemainingAtRisk, 6_000n, "never slashed below zero");
});

test("trust is earned across several dimensions", () => {
  const fresh = computeTrustScore({
    // A new account has no history, so conduct is a neutral prior, not a perfect record.
    age: 0, deviceContinuity: 40, inviteQuality: 0, transactions: 0, conduct: 50, contribution: 0,
  });
  assert.ok(fresh.score < 25);
  assert.equal(fresh.tier, "LIMITED");

  const veteran = computeTrustScore({
    age: 100, deviceContinuity: 100, inviteQuality: 100, transactions: 100, conduct: 100, contribution: 100,
  });
  assert.equal(veteran.score, 100);
  assert.equal(veteran.tier, "ANCHOR");

  const weakest = computeTrustScore({
    age: 90, deviceContinuity: 90, inviteQuality: 10, transactions: 90, conduct: 95, contribution: 90,
  });
  assert.equal(weakest.weakest, "inviteQuality", "the score tells you what to fix");
});

test("bad conduct caps the score, it cannot be averaged away", () => {
  const fraudRing = computeTrustScore({
    age: 100, deviceContinuity: 100, inviteQuality: 100, transactions: 100, conduct: 30, contribution: 100,
  });
  assert.equal(fraudRing.score, 30, "one bad axis cannot be laundered by the others");
  assert.notEqual(fraudRing.tier, "ANCHOR");
});

test("tier boundaries are explicit", () => {
  assert.equal(trustTier(0), "NONE");
  assert.equal(trustTier(1), "LIMITED");
  assert.equal(trustTier(19), "LIMITED");
  assert.equal(trustTier(20), "STANDARD");
  assert.equal(trustTier(49), "STANDARD");
  assert.equal(trustTier(50), "TRUSTED");
  assert.equal(trustTier(79), "TRUSTED");
  assert.equal(trustTier(80), "ANCHOR");
});

test("handles are handles, not mailboxes", () => {
  assert.deepEqual(validateHandle("Dr.Aline"), { ok: true, handle: "dr.aline" });
  assert.equal(validateHandle("ab").ok, false);
  assert.equal(validateHandle("-bad").ok, false);
  assert.equal(validateHandle("1nurse").reason, "LEADING_DIGIT");
  assert.equal(validateHandle("has space").ok, false);
  assert.equal(validateHandle("admin").reason, "RESERVED");
  assert.equal(validateHandle("support").reason, "RESERVED");
  assert.equal(validateHandle("a".repeat(31)).reason, "TOO_LONG");
  assert.equal(formatHandle("dr.aline"), `dr.aline@${HANDLE_DOMAIN}`);
});

test("secret comparison is length-safe and exact", () => {
  assert.equal(secretsMatch("abc123", "abc123"), true);
  assert.equal(secretsMatch("abc123", "abc124"), false);
  assert.equal(secretsMatch("abc", "abcd"), false);
  assert.equal(secretsMatch("", ""), true);
});
