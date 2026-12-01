import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const productionOrigin = "https://notsipbook-api-production-ccf3a85b.up.railway.app";
const retiredOrigin = "https://notsipbook-api-production.up.railway.app";

const sources = {
  "native runtime": "../lib/api/runtime.ts",
  "Android export": "../scripts/android/export-web.mjs",
  "iOS export": "../scripts/ios/build-ios.mjs",
  "Next.js proxy": "../next.config.mjs",
} as const;

describe("native backend origin", () => {
  for (const [label, relativePath] of Object.entries(sources)) {
    it(`${label} targets the live production API`, () => {
      const source = readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");

      assert.ok(
        source.includes(productionOrigin),
        `${label} must use ${productionOrigin}`,
      );
      assert.ok(
        !source.includes(retiredOrigin),
        `${label} must not use the retired API host`,
      );
    });
  }
});
