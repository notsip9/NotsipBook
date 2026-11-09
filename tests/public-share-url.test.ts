import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPublicShareUrl } from "../lib/public-share-url";

describe("public share URLs", () => {
  it("builds canonical post and reel paths and trims trailing slashes", () => {
    assert.equal(
      buildPublicShareUrl("https://notsipbook.vercel.app", "p", "post-1"),
      "https://notsipbook.vercel.app/p/post-1",
    );
    assert.equal(
      buildPublicShareUrl("https://notsipbook.vercel.app/", "r", "reel-1"),
      "https://notsipbook.vercel.app/r/reel-1",
    );
  });
});
