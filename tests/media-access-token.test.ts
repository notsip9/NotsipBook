import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  appendMediaAccessToken,
  clearMediaAccessToken,
  resolveMediaAccessUrl,
  setMediaAccessToken,
  subscribeToMediaAccess,
} from "../lib/api/media-access";

const originalWindow = globalThis.window;

function installTestWindow() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: {
        origin: "https://app.example.test",
        hostname: "app.example.test",
      },
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    },
  });
}

afterEach(() => {
  clearMediaAccessToken();
  if (originalWindow === undefined) {
    Reflect.deleteProperty(globalThis, "window");
  } else {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: originalWindow,
    });
  }
});

describe("reactive media access URLs", () => {
  it("replaces a stale session token instead of preserving it in a received URL", () => {
    installTestWindow();
    setMediaAccessToken("fresh-session-token", "2099-01-01T00:00:00.000Z");

    const resolved = new URL(
      appendMediaAccessToken(
        "https://app.example.test/storage/notsipbook/chat-file.pdf?nb_media_token=revoked-token",
      ),
    );

    assert.equal(resolved.searchParams.get("nb_media_token"), "fresh-session-token");
  });

  it("moves portable local storage URLs onto the active application backend", () => {
    installTestWindow();
    setMediaAccessToken("active-token", "2099-01-01T00:00:00.000Z");

    const resolved = new URL(
      resolveMediaAccessUrl(
        "http://localhost:4000/storage/notsipbook/status.jpg?nb_media_token=old-token",
      ),
    );

    assert.equal(resolved.origin, "https://app.example.test");
    assert.equal(resolved.pathname, "/storage/notsipbook/status.jpg");
    assert.equal(resolved.searchParams.get("nb_media_token"), "active-token");
  });

  it("notifies media consumers when the active token changes", () => {
    installTestWindow();
    let notifications = 0;
    const unsubscribe = subscribeToMediaAccess(() => {
      notifications += 1;
    });

    setMediaAccessToken("first-token", "2099-01-01T00:00:00.000Z");
    setMediaAccessToken("second-token", "2099-01-01T00:00:00.000Z");
    setMediaAccessToken("second-token", "2099-01-01T00:00:00.000Z");
    unsubscribe();

    assert.equal(notifications, 2);
  });

  it("does not attach an expired media token", () => {
    installTestWindow();
    setMediaAccessToken("expired-token", "2020-01-01T00:00:00.000Z");

    const resolved = new URL(
      appendMediaAccessToken(
        "https://app.example.test/storage/notsipbook/photo.jpg?nb_media_token=old-token",
      ),
    );

    assert.equal(resolved.searchParams.has("nb_media_token"), false);
  });
});
