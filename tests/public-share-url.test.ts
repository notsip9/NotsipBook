import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildFeedDeepLinkUrl, buildPublicShareUrl } from "../lib/public-share-url";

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

  it("builds in-app deep links for non-public content", () => {
    const postId = "11111111-1111-4111-8111-111111111111";
    const reelId = "22222222-2222-4222-8222-222222222222";

    assert.equal(
      buildFeedDeepLinkUrl("https://notsipbook.vercel.app", "p", postId),
      `https://notsipbook.vercel.app/#post-${postId}`,
    );
    assert.equal(
      buildFeedDeepLinkUrl("https://notsipbook.vercel.app/", "r", reelId),
      `https://notsipbook.vercel.app/#reel-${reelId}`,
    );
  });
});
