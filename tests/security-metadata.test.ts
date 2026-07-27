import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeCallMetadata } from "../backend/src/lib/call-metadata";
import { sanitizeUserMessageMetadata } from "../backend/src/lib/message-metadata";
import { constantTimeTokenEqual } from "../backend/src/lib/security";

describe("message metadata sanitizer", () => {
  it("removes server-owned message and payment fields", () => {
    const sanitized = sanitizeUserMessageMetadata({
      displayType: "notsip_transfer",
      amountNotsip: "1000.00",
      transferReference: "NBX-FAKE",
      deliveredTo: ["other-user"],
      filename: "note.pdf",
    });

    assert.deepEqual(sanitized, {
      filename: "note.pdf",
    });
  });

  it("keeps allowed structured message metadata and clamps arrays", () => {
    const sanitized = sanitizeUserMessageMetadata({
      displayType: "poll",
      options: [" Yes ", "", "No", "Maybe", "A", "B", "C", "D", "E", "F"],
      waveform: [-1, 0.25, Number.NaN, 2],
    });

    assert.deepEqual(sanitized, {
      displayType: "poll",
      options: ["Yes", "No", "Maybe", "A", "B", "C", "D", "E"],
      waveform: [0, 0.25, 1],
    });
  });

  it("keeps finite voice duration metadata and clamps it to one hour", () => {
    assert.deepEqual(
      sanitizeUserMessageMetadata({
        durationSeconds: 18.6,
      }),
      {
        durationSeconds: 19,
      },
    );
    assert.deepEqual(
      sanitizeUserMessageMetadata({
        durationSeconds: 9_999,
      }),
      {
        durationSeconds: 3_600,
      },
    );
    assert.deepEqual(
      sanitizeUserMessageMetadata({
        durationSeconds: Number.NaN,
      }),
      {},
    );
  });
});

describe("call metadata sanitizer", () => {
  it("removes timeline fields managed by the server", () => {
    const sanitized = sanitizeCallMetadata({
      codec: "opus",
      timelineLogged: true,
      timelineMessageId: "message-id",
    });

    assert.deepEqual(sanitized, {
      codec: "opus",
    });
  });
});

describe("constant-time token comparison", () => {
  it("compares bearer-like tokens by digest without leaking length through early return", () => {
    assert.equal(constantTimeTokenEqual("secret-token", "secret-token"), true);
    assert.equal(constantTimeTokenEqual("secret-token", "secret-token-extra"), false);
    assert.equal(constantTimeTokenEqual("", "secret-token"), false);
  });
});
