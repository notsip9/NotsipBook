import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

type MomoHelpers = {
  normalizeMsisdn: (value: string) => string;
  buildCallbackSignature: (referenceId: string) => string;
  verifyCallbackSignature: (referenceId: string, signature: string) => boolean;
  buildCallbackUrl: (referenceId: string) => string | undefined;
  isMomoConfigured: (config: {
    enabled: boolean;
    subscriptionKey?: string;
    apiUserId?: string;
    apiKey?: string;
  }) => boolean;
};

let helpers: MomoHelpers;

const referenceId = "0b6f7a2e-5a4d-4f7c-9f1e-2d3c4b5a6e7f";

before(async () => {
  process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:5432/notsipbook_test";
  process.env.JWT_SECRET ??= "unit-test-jwt-secret-000000000000";
  process.env.COOKIE_SECURE ??= "true";
  process.env.INTERNAL_SERVICE_TOKEN ??= "unit-test-internal-token-000000";
  process.env.MTN_CALLBACK_SECRET ??= "unit-test-momo-callback-secret-0000";
  process.env.MTN_CALLBACK_BASE_URL ??= "https://api.example.test";
  process.env.MTN_DEFAULT_COUNTRY_CODE ??= "250";

  helpers = await import("../backend/src/lib/momo/adapter");
});

describe("MoMo adapter helpers", () => {
  it("normalizes Rwandan local numbers to the MTN international format", () => {
    assert.equal(helpers.normalizeMsisdn("0793492875"), "250793492875");
    assert.equal(helpers.normalizeMsisdn("+250 788 123 456"), "250788123456");
    assert.equal(helpers.normalizeMsisdn("250793492875"), "250793492875");
  });

  it("leaves sandbox test MSISDNs unchanged", () => {
    assert.equal(helpers.normalizeMsisdn("46733123450"), "46733123450");
  });

  it("signs callback URLs with a reference-specific HMAC", () => {
    const signature = helpers.buildCallbackSignature(referenceId);

    assert.match(signature, /^[a-f0-9]{64}$/);
    assert.equal(helpers.verifyCallbackSignature(referenceId, signature), true);
    assert.equal(helpers.verifyCallbackSignature(referenceId, signature.replace(/^./, "0")), false);
    assert.equal(helpers.verifyCallbackSignature("11111111-1111-4111-8111-111111111111", signature), false);
    assert.equal(helpers.verifyCallbackSignature(referenceId, "not-a-signature"), false);
  });

  it("builds a transaction-specific callback URL", () => {
    const url = helpers.buildCallbackUrl(referenceId);

    assert.ok(url);
    assert.match(
      url,
      new RegExp(`^https://api\\.example\\.test/v1/payments/momo/callback/${referenceId}/[a-f0-9]{64}$`),
    );
  });
});
