import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMissingLocalMediaFileError } from "../backend/src/lib/media-file-errors";

describe("missing local media error detection", () => {
  it("recognizes ENOENT filesystem errors", () => {
    assert.equal(
      isMissingLocalMediaFileError(Object.assign(new Error("missing"), { code: "ENOENT" })),
      true,
    );
  });

  it("does not classify other filesystem errors as missing media", () => {
    assert.equal(isMissingLocalMediaFileError(Object.assign(new Error("denied"), { code: "EACCES" })), false);
    assert.equal(isMissingLocalMediaFileError(new Error("unknown")), false);
    assert.equal(isMissingLocalMediaFileError(null), false);
  });
});
