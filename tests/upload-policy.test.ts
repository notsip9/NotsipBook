import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MediaPurpose, MessageType } from "@prisma/client";
import {
  assertMediaUploadAllowed,
  getChatMessageMediaPolicy,
} from "../backend/src/lib/media-policy";
import {
  getEffectiveFileType,
  validateUploadBasics,
} from "../lib/media/upload-policy";

describe("media upload policy", () => {
  it("allows verification documents as images, PDFs, Office files, archives, and plain text", () => {
    assert.doesNotThrow(() =>
      validateUploadBasics({ name: "license.jpg", size: 512_000, type: "image/jpeg" }, "DOCUMENT"),
    );
    assert.doesNotThrow(() =>
      validateUploadBasics({ name: "license.pdf", size: 512_000, type: "application/pdf" }, "DOCUMENT"),
    );
    assert.doesNotThrow(() =>
      validateUploadBasics({ name: "license.txt", size: 32_000, type: "text/plain" }, "DOCUMENT"),
    );
    assert.doesNotThrow(() =>
      validateUploadBasics(
        {
          name: "license.docx",
          size: 64_000,
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
        "DOCUMENT",
      ),
    );
    assert.doesNotThrow(() =>
      validateUploadBasics(
        {
          name: "records.xlsx",
          size: 64_000,
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
        "CHAT",
      ),
    );
    assert.doesNotThrow(() =>
      assertMediaUploadAllowed({
        purpose: MediaPurpose.CHAT,
        filename: "attachments.zip",
        contentType: "application/octet-stream",
        sizeBytes: 64_000,
      }),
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

  it("accepts every supported chat attachment category across frontend and backend policy", () => {
    const cases = [
      { name: "photo.jpg", browserType: "image/jpeg", expectedType: "image/jpeg", messageType: MessageType.IMAGE },
      { name: "clip.mp4", browserType: "video/mp4", expectedType: "video/mp4", messageType: MessageType.VIDEO },
      { name: "recording.mp3", browserType: "audio/mpeg", expectedType: "audio/mpeg", messageType: MessageType.AUDIO },
      { name: "voice-note.wav", browserType: "audio/wav", expectedType: "audio/wav", messageType: MessageType.AUDIO },
      { name: "document.pdf", browserType: "application/octet-stream", expectedType: "application/pdf", messageType: MessageType.DOCUMENT },
      { name: "legacy-word.doc", browserType: "application/octet-stream", expectedType: "application/msword", messageType: MessageType.DOCUMENT },
      {
        name: "word.docx",
        browserType: "application/octet-stream",
        expectedType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        messageType: MessageType.DOCUMENT,
      },
      { name: "legacy-sheet.xls", browserType: "application/octet-stream", expectedType: "application/vnd.ms-excel", messageType: MessageType.DOCUMENT },
      {
        name: "sheet.xlsx",
        browserType: "application/octet-stream",
        expectedType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        messageType: MessageType.DOCUMENT,
      },
      { name: "legacy-slides.ppt", browserType: "application/octet-stream", expectedType: "application/vnd.ms-powerpoint", messageType: MessageType.DOCUMENT },
      {
        name: "slides.pptx",
        browserType: "application/octet-stream",
        expectedType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        messageType: MessageType.DOCUMENT,
      },
      { name: "archive.zip", browserType: "application/octet-stream", expectedType: "application/zip", messageType: MessageType.DOCUMENT },
      { name: "notes.txt", browserType: "application/octet-stream", expectedType: "text/plain", messageType: MessageType.DOCUMENT },
      { name: "table.csv", browserType: "application/octet-stream", expectedType: "text/csv", messageType: MessageType.DOCUMENT },
    ] as const;

    for (const attachment of cases) {
      const file = {
        name: attachment.name,
        size: 64_000,
        type: attachment.browserType,
      };
      const effectiveType = getEffectiveFileType(file);
      const messagePolicy = getChatMessageMediaPolicy(attachment.messageType);

      assert.equal(effectiveType, attachment.expectedType, attachment.name);
      assert.doesNotThrow(() => validateUploadBasics(file, "CHAT"), attachment.name);
      assert.doesNotThrow(
        () =>
          assertMediaUploadAllowed({
            purpose: MediaPurpose.CHAT,
            filename: attachment.name,
            contentType: attachment.browserType,
            sizeBytes: attachment.size,
          }),
        attachment.name,
      );
      assert.ok(messagePolicy, attachment.name);
      assert.equal(
        messagePolicy.allowedMimePrefixes.some((prefix) => effectiveType.startsWith(prefix)) ||
          messagePolicy.allowedMimeTypes.includes(effectiveType),
        true,
        attachment.name,
      );
    }
  });
});
