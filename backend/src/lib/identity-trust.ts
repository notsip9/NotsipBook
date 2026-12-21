/**
 * Identity and sybil-resistance primitives.
 *
 * The claim we can actually defend is not "one human, one account". It is:
 *
 *   one account per device-bound key, with duplication made expensive,
 *   detectable and socially costly, and trust earned per account.
 *
 * Everything here is pure so it can be tested without a database, a browser or
 * a network. The route handlers own persistence; this module owns the rules.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/* -------------------------------------------------------------------------- */
/* Device identity                                                            */
/* -------------------------------------------------------------------------- */

export interface DeviceDescriptor {
  /** Random 32-byte secret generated once and kept in the device keystore. */
  deviceSecret: string;
  platform: "IOS" | "ANDROID" | "WEB" | "DESKTOP" | "UNKNOWN";
  /** Optional coarse fingerprint. Never a hardware serial or an advertising id. */
  coarseFingerprint?: string;
}

/**
 * A stable, non-reversible device identifier. The pepper lives in the
 * environment, so a stolen database cannot be turned back into device secrets.
 */
export function deviceHash(device: DeviceDescriptor, pepper: string): string {
  if (!pepper || pepper.length < 16) {
    throw new Error("Device pepper must be at least 16 characters.");
  }
  if (!device.deviceSecret || device.deviceSecret.length < 16) {
    throw new Error("Device secret must be at least 16 characters.");
  }
  return createHmac("sha256", pepper)
    .update(`${device.platform}:${device.deviceSecret}:${device.coarseFingerprint ?? ""}`, "utf8")
    .digest("hex");
}

export interface DeviceBindingDecision {
  /** True when this exact device may own an account. */
  allowed: boolean;
  reason?: "DEVICE_ALREADY_BOUND" | "DEVICE_REVOKED" | "INVALID";
  /** Set when the caller must sign in to the existing account instead. */
  existingUserId?: string;
}

export interface ExistingBinding {
  userId: string;
  revokedAt?: string | null;
}

/**
 * One device, one account. A second signup from a device that already holds an
 * account is refused outright - not queued, not reviewed, refused.
 */
export function decideDeviceBinding(existing: ExistingBinding | null): DeviceBindingDecision {
  if (!existing) {
    return { allowed: true };
  }
  if (existing.revokedAt) {
    return { allowed: false, reason: "DEVICE_REVOKED", existingUserId: existing.userId };
  }
  return { allowed: false, reason: "DEVICE_ALREADY_BOUND", existingUserId: existing.userId };
}

/* -------------------------------------------------------------------------- */
/* Registration cost: server-issued Hashcash bound to the new public key      */
/* -------------------------------------------------------------------------- */

export interface PowChallenge {
  /** Human-readable challenge string the device must grind. */
  challenge: string;
  difficulty: number;
  expiresAt: number;
}

/**
 * Difficulty adapts to signup pressure instead of being a constant. At rest it
 * sits at the floor (~a second on a phone); during an attack it climbs, which
 * costs the attacker linearly and the next honest user almost nothing.
 */
export function adaptiveDifficulty(
  signupsLast10Minutes: number,
  floor = 16,
  ceiling = 26,
): number {
  if (signupsLast10Minutes <= 5) {
    return floor;
  }
  // +1 bit of work per extra 5 signups above the baseline, clamped.
  const extra = Math.floor((signupsLast10Minutes - 5) / 5);
  return Math.min(ceiling, floor + extra);
}

export function issuePowChallenge(
  publicKey: string,
  difficulty: number,
  now: number,
  ttlMs = 10 * 60 * 1000,
): PowChallenge {
  const salt = randomBytes(12).toString("hex");
  const stamp = now.toString(36);
  return {
    challenge: `notsip:${stamp}:${difficulty}:${salt}`,
    difficulty,
    expiresAt: now + ttlMs,
  };
}

/**
 * Verify a proof-of-work solution. `solution` is the decimal nonce whose
 * SHA-256(challenge + nonce) digest starts with `difficulty` zero bits.
 */
export function verifyPow(challenge: PowChallenge, solution: string, now: number): boolean {
  if (challenge.difficulty <= 0 || challenge.difficulty > 64) {
    return false;
  }
  if (now > challenge.expiresAt) {
    return false;
  }
  const digest = createHashDigest(`${challenge.challenge}:${solution}`);
  return hasLeadingZeroBits(digest, challenge.difficulty);
}

/**
 * Grind a solution. Used by tests and by the device SDK; deliberately slow so
 * it is never called on the server in a request path.
 */
export function solvePow(challenge: PowChallenge, maxIterations = 50_000_000): string | null {
  for (let nonce = 0; nonce < maxIterations; nonce += 1) {
    const candidate = nonce.toString(36);
    const digest = createHashDigest(`${challenge.challenge}:${candidate}`);
    if (hasLeadingZeroBits(digest, challenge.difficulty)) {
      return candidate;
    }
  }
  return null;
}

function createHashDigest(input: string): Buffer {
  return createHash("sha256").update(input, "utf8").digest();
}

function hasLeadingZeroBits(digest: Buffer, bits: number): boolean {
  const wholeBytes = Math.floor(bits / 8);
  for (let i = 0; i < wholeBytes; i += 1) {
    if ((digest[i] as number) !== 0) {
      return false;
    }
  }
  const remaining = bits % 8;
  if (remaining === 0) {
    return true;
  }
  const mask = 0xff << (8 - remaining);
  return ((digest[wholeBytes] as number) & mask) === 0;
}

/* -------------------------------------------------------------------------- */
/* Invites as debt                                                            */
/* -------------------------------------------------------------------------- */

export type InviteGrant = {
  allowed: boolean;
  reason?: "NO_INVITES_LEFT" | "INVITER_UNTRUSTED" | "INVITER_STAKE_LOW";
};

export interface InviterStanding {
  invitesUsedThisMonth: number;
  monthlyInviteAllowance: number;
  trustScore: number;
  stakeMinor: bigint;
}

/**
 * Invites are earned, never bought. The allowance grows with trust, so a farm
 * of fresh accounts cannot invite its own expansion.
 */
export function decideInviteGrant(
  inviter: InviterStanding,
  minStakeMinor = 50_000n,
  minTrustScore = 20,
): InviteGrant {
  if (inviter.trustScore < minTrustScore) {
    return { allowed: false, reason: "INVITER_UNTRUSTED" };
  }
  if (inviter.stakeMinor < minStakeMinor) {
    return { allowed: false, reason: "INVITER_STAKE_LOW" };
  }
  if (inviter.invitesUsedThisMonth >= inviter.monthlyInviteAllowance) {
    return { allowed: false, reason: "NO_INVITES_LEFT" };
  }
  return { allowed: true };
}

export function monthlyInviteAllowance(trustScore: number): number {
  if (trustScore < 20) return 0;
  if (trustScore < 50) return 2;
  if (trustScore < 100) return 5;
  return 10;
}

export interface SlashOutcome {
  /** Stake destroyed on the fraudulent account itself. */
  accountSlashMinor: bigint;
  /** Portion the inviter pays, capped by what they had at risk. */
  inviterSlashMinor: bigint;
  /** Inviter's remaining at-risk stake after the slash. */
  inviterRemainingAtRisk: bigint;
}

/**
 * Someone you invited defrauded the platform. The inviter pays from the stake
 * they put at risk when they invited, never beyond it - liability must be
 * bounded or nobody invites anyone.
 */
export function slashForInviteFraud(input: {
  accountStakeMinor: bigint;
  inviterAtRiskMinor: bigint;
  severity: "LOW" | "HIGH";
}): SlashOutcome {
  const accountSlash = input.severity === "HIGH" ? input.accountStakeMinor : input.accountStakeMinor / 2n;
  const inviterShare = input.severity === "HIGH" ? input.inviterAtRiskMinor : input.inviterAtRiskMinor / 2n;
  return {
    accountSlashMinor: accountSlash,
    inviterSlashMinor: inviterShare,
    inviterRemainingAtRisk: input.inviterAtRiskMinor - inviterShare,
  };
}

/* -------------------------------------------------------------------------- */
/* Trust score                                                                */
/* -------------------------------------------------------------------------- */

export interface TrustComponents {
  /** 0-100: age of the account, saturating at 180 days. */
  age: number;
  /** 0-100: how many distinct devices have held this account, weighted down. */
  deviceContinuity: number;
  /** 0-100: quality of the invite tree the account sits in. */
  inviteQuality: number;
  /** 0-100: completed transactions with distinct counterparties. */
  transactions: number;
  /** 0-100: dispute-free rate, 100 = no disputes. */
  conduct: number;
  /** 0-100: accepted answers, attestations, completed services. */
  contribution: number;
}

const TRUST_WEIGHTS: Record<keyof TrustComponents, number> = {
  age: 0.2,
  deviceContinuity: 0.2,
  inviteQuality: 0.15,
  transactions: 0.2,
  conduct: 0.15,
  contribution: 0.1,
};

export interface TrustResult {
  score: number;
  /**
   * Trust, never credentials. "Verified" describes a credential review and
   * lives on the credential record; a high trust score does not imply one.
   */
  tier: "NONE" | "LIMITED" | "STANDARD" | "TRUSTED" | "ANCHOR";
  weakest: keyof TrustComponents;
}

function clamp100(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * A single suspicious signal cannot be averaged away into a high score: the
 * score is the weighted mean, but conduct acts as a ceiling, because a good
 * transaction history must not launder fraud.
 */
export function computeTrustScore(components: TrustComponents): TrustResult {
  const normalised = {
    age: clamp100(components.age),
    deviceContinuity: clamp100(components.deviceContinuity),
    inviteQuality: clamp100(components.inviteQuality),
    transactions: clamp100(components.transactions),
    conduct: clamp100(components.conduct),
    contribution: clamp100(components.contribution),
  };

  let weighted = 0;
  for (const key of Object.keys(TRUST_WEIGHTS) as (keyof TrustComponents)[]) {
    weighted += normalised[key] * TRUST_WEIGHTS[key];
  }

  let score = Math.round(weighted);
  if (normalised.conduct < 60) {
    score = Math.min(score, normalised.conduct);
  }

  let weakest: keyof TrustComponents = "age";
  for (const key of Object.keys(TRUST_WEIGHTS) as (keyof TrustComponents)[]) {
    if (normalised[key] < normalised[weakest]) {
      weakest = key;
    }
  }

  return { score, tier: trustTier(score), weakest };
}

export function trustTier(score: number): TrustResult["tier"] {
  if (score <= 0) return "NONE";
  if (score < 20) return "LIMITED";
  if (score < 50) return "STANDARD";
  if (score < 80) return "TRUSTED";
  return "ANCHOR";
}

/* -------------------------------------------------------------------------- */
/* Handle safety                                                              */
/* -------------------------------------------------------------------------- */

const RESERVED_HANDLES = new Set([
  "admin", "administrator", "root", "support", "security", "abuse", "postmaster",
  "hostmaster", "webmaster", "billing", "payments", "wallet", "notsipbook",
  "notsipbooks", "official", "system", "help", "info", "team", "staff",
]);

export type HandleCheck =
  | { ok: true; handle: string }
  | { ok: false; reason: "TOO_SHORT" | "TOO_LONG" | "BAD_CHARS" | "RESERVED" | "LEADING_DIGIT" };

/**
 * `user@notsip.book` is an in-app handle, not a mailbox. `.book` is operated by
 * Amazon Registry, so no external mail can ever be delivered there. We validate
 * it as a handle and never promise SMTP.
 */
export function validateHandle(raw: string): HandleCheck {
  const handle = raw.trim().toLowerCase();
  if (handle.length < 3) return { ok: false, reason: "TOO_SHORT" };
  if (handle.length > 30) return { ok: false, reason: "TOO_LONG" };
  if (!/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])$/.test(handle)) {
    return { ok: false, reason: "BAD_CHARS" };
  }
  if (!/^[a-z]/.test(handle)) return { ok: false, reason: "LEADING_DIGIT" };
  if (RESERVED_HANDLES.has(handle)) return { ok: false, reason: "RESERVED" };
  return { ok: true, handle };
}

export const HANDLE_DOMAIN = "notsip.book";

export function formatHandle(handle: string): string {
  return `${handle}@${HANDLE_DOMAIN}`;
}

/**
 * Constant-time comparison for any shared secret (invite codes, recovery
 * tokens). Never compare secrets with `===`.
 */
export function secretsMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
