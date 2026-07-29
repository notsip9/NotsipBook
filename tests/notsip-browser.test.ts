import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildNotsipBrowserSearchUrl } from "../lib/notsip-browser";

describe("NotsipBrowser search URL", () => {
  it("remains unavailable when no browser deployment is configured", () => {
    assert.equal(buildNotsipBrowserSearchUrl("hypertension", ""), null);
  });

  it("builds a medical search handoff without dropping an existing base path", () => {
    const searchUrl = new URL(
      buildNotsipBrowserSearchUrl(" maternal health ", "https://browser.notsip.test/workspace")!,
    );

    assert.equal(searchUrl.origin, "https://browser.notsip.test");
    assert.equal(searchUrl.pathname, "/workspace/search");
    assert.equal(searchUrl.searchParams.get("q"), "maternal health");
    assert.equal(searchUrl.searchParams.get("source"), "notsipbook");
  });
});
