import assert from "node:assert/strict";
import test from "node:test";

import {
  CATEGORY_LABELS,
  VERIFICATION_DISCLOSURE,
  credentialIsCurrent,
  describePosition,
  describeProvenance,
  identityLevel,
  type PublicBadge,
  type PublicPosition,
} from "../backend/src/lib/identity-presentation";

const NOW = Date.parse("2026-12-13T10:00:00.000Z");

function badge(overrides: Partial<PublicBadge> = {}): PublicBadge {
  return {
    category: "HEALTH",
    categoryLabel: "health professional",
    title: "Registered Nurse",
    issuer: "Rwanda Nurses and Midwives Council",
    jurisdiction: "RW",
    status: "CURRENT",
    reviewedAt: "2026-11-12T00:00:00.000Z",
    expiresAt: "2028-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function position(overrides: Partial<PublicPosition> = {}): PublicPosition {
  return {
    institution: "CHUK",
    role: "ICU Nurse",
    department: "Intensive Care",
    status: "ACTIVE",
    location: "Kigali, RW",
    confirmedAt: "2026-11-12T00:00:00.000Z",
    ...overrides,
  };
}

test("an expired credential is never current", () => {
  assert.equal(credentialIsCurrent({ expiresAt: null }, NOW), true);
  assert.equal(credentialIsCurrent({ expiresAt: "2027-01-01T00:00:00.000Z" }, NOW), true);
  assert.equal(credentialIsCurrent({ expiresAt: "2026-01-01T00:00:00.000Z" }, NOW), false);
  assert.equal(credentialIsCurrent({ expiresAt: "2026-12-13T10:00:00.000Z" }, NOW), false, "expiry is exclusive");
  assert.equal(credentialIsCurrent({ expiresAt: "not-a-date" }, NOW), false, "garbage fails closed");
});

test("the headline names the qualification, the employer and the place", () => {
  assert.equal(describePosition([badge()], [position()]), "Verified Registered Nurse · CHUK · Kigali, RW");
  assert.equal(describePosition([badge()], []), "Verified Registered Nurse");
  assert.equal(describePosition([], [position()]), "Identity verified · CHUK · Kigali, RW");
});

test("an expired badge is not advertised as a current qualification", () => {
  const expired = badge({ status: "EXPIRED" });
  const headline = describePosition([expired], [position()]);
  assert.equal(headline, "Identity verified · CHUK · Kigali, RW", "expired work is not a claim");
  assert.ok(!headline?.includes("Verified Registered Nurse"));
});

test("nothing defensible means no badge at all", () => {
  assert.equal(describePosition([], []), null);
  assert.equal(describePosition([badge({ status: "EXPIRED" })], []), null);
});

test("identity level only rises on confirmed facts", () => {
  assert.equal(identityLevel({ currentCredentialCount: 0, confirmedActivePositionCount: 0, legacyApproved: false }), "UNVERIFIED");
  assert.equal(identityLevel({ currentCredentialCount: 0, confirmedActivePositionCount: 0, legacyApproved: true }), "IDENTITY_VERIFIED");
  assert.equal(identityLevel({ currentCredentialCount: 1, confirmedActivePositionCount: 0, legacyApproved: true }), "CREDENTIAL_VERIFIED");
  assert.equal(identityLevel({ currentCredentialCount: 1, confirmedActivePositionCount: 1, legacyApproved: true }), "EMPLOYMENT_CONFIRMED");
});

test("provenance says who, when and until when", () => {
  assert.equal(
    describeProvenance(badge()),
    "Issued by Rwanda Nurses and Midwives Council · RW · reviewed 2026-11-12 · valid until 2028-01-01",
  );
  assert.match(describeProvenance(badge({ issuer: null })), /Issued by an unnamed body/);
  assert.match(describeProvenance(badge({ status: "EXPIRED" })), /EXPIRED/);
});

test("every category a person can pick has readable wording", () => {
  for (const category of ["HEALTH", "LAW", "ENGINEERING", "EDUCATION", "FINANCE", "TRADES", "BUSINESS", "AGRICULTURE", "PUBLIC_SERVICE", "STUDENT", "OTHER"]) {
    assert.ok(CATEGORY_LABELS[category], `missing label for ${category}`);
  }
});

test("the disclosure is always available and does not overclaim", () => {
  assert.match(VERIFICATION_DISCLOSURE, /not a guarantee of competence or conduct/);
});
