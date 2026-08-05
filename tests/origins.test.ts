import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAllowedOrigin } from "../backend/src/lib/origins";

describe("packaged app origins", () => {
  it("allows the HTTPS Capacitor WebView origins used by production builds", () => {
    assert.equal(isAllowedOrigin("https://localhost"), true);
    assert.equal(isAllowedOrigin("https://127.0.0.1"), true);
  });

  it("rejects unrelated origins in production", () => {
    assert.equal(isAllowedOrigin("https://attacker.example"), false);
  });
});
