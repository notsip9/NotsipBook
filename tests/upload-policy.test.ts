import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MediaPurpose } from "@prisma/client";
import { assertMediaUploadAllowed } from "../backend/src/lib/media-policy";
import { validateUploadBasics } from "../lib/media/upload-policy";

describe("media upload policy", () => {
  it("allows verification documents as images, PDFs, and plain text", () => {
    assert.doesNotThrow(() =>
      validateUploadBasics({ name: "license.jpg", size: 512_000, type: "image/jpeg" }, "DOCUMENT"),
    );
    assert.doesNotThrow(() =>
      validateUploadBasics({ name: "license.pdf", size: 512_000, type: "application/pdf" }, "DOCUMENT"),
    );
    assert.doesNotThrow(() =>
      validateUploadBasics({ name: "license.txt", size: 32_000, type: "text/plain" }, "DOCUMENT"),
    );
  });

  it("rejects executable-like files for verification documents", () => {
    assert.throws(
      () => validateUploadBasics({ name: "license.exe", size: 32_000, type: "application/x-msdownload" }, "DOCUMENT"),
      /document does not support this file type/i,
    );
  });

  it("rejects SVG uploads even where images are accepted", () => {
    assert.throws(
      () => validateUploadBasics({ name: "profile.svg", size: 4_000, type: "image/svg+xml" }, "PROFILE"),
      /profile photo does not support this file type/i,
    );
    assert.throws(
      () =>
        assertMediaUploadAllowed({
          purpose: MediaPurpose.POST,
          filename: "diagram.svg",
          contentType: "image/svg+xml",
          sizeBytes: 4_000,
        }),
      /post media does not support this file type/i,
    );
  });
});
