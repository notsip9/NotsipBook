import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scrubSentryEvent } from "../lib/sentry-event";

describe("Sentry event privacy scrubbing", () => {
  it("removes credentials, request bodies, cookies, and direct user identifiers", () => {
    const event = scrubSentryEvent({
      user: {
        id: "user-1",
        email: "private@example.com",
        username: "private-user",
      },
      request: {
        cookies: {
          nb_access_token: "secret",
        },
        data: {
          message: "private clinical content",
        },
        headers: {
          Authorization: "Bearer secret",
          Cookie: "nb_access_token=secret",
          "X-Request-Id": "request-1",
        },
      },
    });

    assert.deepEqual(event.user, { id: "user-1" });
    assert.equal(event.request?.cookies, undefined);
    assert.equal(event.request?.data, undefined);
    assert.deepEqual(event.request?.headers, {
      "X-Request-Id": "request-1",
    });
  });
});
