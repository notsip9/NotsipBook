import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveMessageReactionActive } from "../backend/src/lib/message-reactions";

describe("message reaction reconciliation", () => {
  it("preserves toggle behavior when no desired state is supplied", () => {
    assert.equal(resolveMessageReactionActive(false), true);
    assert.equal(resolveMessageReactionActive(true), false);
  });

  it("uses desired state for idempotent offline retries", () => {
    assert.equal(resolveMessageReactionActive(false, true), true);
    assert.equal(resolveMessageReactionActive(true, true), true);
    assert.equal(resolveMessageReactionActive(false, false), false);
    assert.equal(resolveMessageReactionActive(true, false), false);
  });
});
