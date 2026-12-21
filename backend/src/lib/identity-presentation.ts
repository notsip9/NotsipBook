/**
 * Presentation of a verified professional identity.
 *
 * Pure functions only: the public profile card is the most consequential text
 * we render, so the wording rules are testable without a database or a server.
 *
 * The rule this file enforces: never state a qualification we cannot trace to a
 * reviewer and a date, and never leave an expired credential looking current.
 */

export const CATEGORY_LABELS: Record<string, string> = {
  HEALTH: "health professional",
  LAW: "legal professional",
  ENGINEERING: "engineer",
  EDUCATION: "educator",
  FINANCE: "finance professional",
  TRADES: "tradesperson",
  BUSINESS: "business owner",
  AGRICULTURE: "agricultural professional",
  PUBLIC_SERVICE: "public servant",
  STUDENT: "student",
  OTHER: "professional",
};

export type IdentityLevel = "UNVERIFIED" | "IDENTITY_VERIFIED" | "CREDENTIAL_VERIFIED" | "EMPLOYMENT_CONFIRMED";

export interface PublicBadge {
  category: string;
  categoryLabel: string;
  title: string;
  issuer: string | null;
  jurisdiction: string;
  status: "CURRENT" | "EXPIRED";
  reviewedAt: string | null;
  expiresAt: string | null;
}

export interface PublicPosition {
  institution: string;
  role: string;
  department: string | null;
  status: "ACTIVE" | "ON_LEAVE" | "ENDED" | "PENDING";
  location: string | null;
  confirmedAt: string | null;
}

/** A credential with no expiry is treated as current; one past expiry is not. */
export function credentialIsCurrent(
  credential: { expiresAt: Date | string | null; reviewedAt?: Date | string | null },
  now = Date.now(),
): boolean {
  if (!credential.expiresAt) {
    return true;
  }
  const expiry = typeof credential.expiresAt === "string" ? Date.parse(credential.expiresAt) : credential.expiresAt.getTime();
  if (Number.isNaN(expiry)) {
    return false;
  }
  return expiry > now;
}

/**
 * The one-line answer a stranger needs: "Verified Registered Nurse · CHUK,
 * Kigali". Returns null when there is nothing defensible to say, so the UI shows
 * no badge rather than a vague one.
 */
export function describePosition(badges: PublicBadge[], positions: PublicPosition[]): string | null {
  const current = badges.filter((badge) => badge.status === "CURRENT");
  const active = positions.find((position) => position.status === "ACTIVE") ?? positions[0];

  if (current.length === 0 && !active) {
    return null;
  }

  const parts: string[] = [];
  const badge = current[0];

  parts.push(badge ? `Verified ${badge.title || badge.categoryLabel}` : "Identity verified");

  if (active) {
    parts.push(active.institution);
    if (active.location) {
      parts.push(active.location);
    }
  }

  return parts.join(" · ");
}

/**
 * Identity level is the highest *confirmed* claim, in order. A pending claim
 * never raises the level, and an expired credential never counts.
 */
export function identityLevel(input: {
  currentCredentialCount: number;
  confirmedActivePositionCount: number;
  legacyApproved: boolean;
}): IdentityLevel {
  if (input.confirmedActivePositionCount > 0) {
    return "EMPLOYMENT_CONFIRMED";
  }
  if (input.currentCredentialCount > 0) {
    return "CREDENTIAL_VERIFIED";
  }
  if (input.legacyApproved) {
    return "IDENTITY_VERIFIED";
  }
  return "UNVERIFIED";
}

/**
 * The disclosure that must sit next to every badge. Verification is a statement
 * about documents, not about skill or character.
 */
export const VERIFICATION_DISCLOSURE =
  "Verification reflects the documents and confirmations we reviewed on the dates shown. It is not a guarantee of competence or conduct.";

/** Who confirmed it, when, and what they confirmed - for the detail drawer. */
export function describeProvenance(badge: PublicBadge): string {
  const issuer = badge.issuer ?? "an unnamed body";
  const reviewed = badge.reviewedAt ? new Date(badge.reviewedAt).toISOString().slice(0, 10) : null;
  const expiry = badge.expiresAt ? new Date(badge.expiresAt).toISOString().slice(0, 10) : null;

  const parts = [`Issued by ${issuer}`, badge.jurisdiction];
  if (reviewed) {
    parts.push(`reviewed ${reviewed}`);
  }
  if (expiry) {
    parts.push(`valid until ${expiry}`);
  }
  if (badge.status === "EXPIRED") {
    parts.push("EXPIRED");
  }

  return parts.join(" · ");
}
