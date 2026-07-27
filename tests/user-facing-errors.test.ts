import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getUserFacingErrorMessage } from "../lib/errors/user-facing";

describe("user-facing error normalization", () => {
  it("preserves intentional product and validation messages", () => {
    assert.equal(
      getUserFacingErrorMessage(
        new Error("This file is too large to upload."),
        "Unable to upload this file.",
      ),
      "This file is too large to upload.",
    );
  });

  it("filters network, storage, and runtime implementation details", () => {
    const fallback = "Unable to upload this file.";
    assert.equal(getUserFacingErrorMessage(new Error("Failed to fetch"), fallback), fallback);
    assert.equal(
      getUserFacingErrorMessage(
        new Error("PUT https://s3.us-east-005.backblazeb2.com/bucket failed"),
        fallback,
      ),
      fallback,
    );
    assert.equal(
      getUserFacingErrorMessage(
        new TypeError("Cannot read properties of undefined (reading 'url')"),
        fallback,
      ),
      fallback,
    );
  });
});
