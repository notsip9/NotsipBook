import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertSafeCookieAuthRequest } from "../backend/src/lib/csrf";
import { AppError } from "../backend/src/lib/errors";

type TestRequest = Parameters<typeof assertSafeCookieAuthRequest>[0];
const configuredOrigin =
  process.env.APP_ORIGINS?.split(",").map((origin) => origin.trim()).find(Boolean) ??
  "https://notsipbook.vercel.app";

function request(overrides: Partial<TestRequest> = {}): TestRequest {
  return {
    method: "POST",
    headers: {},
    cookies: {
      nb_access_token: "cookie-access-token",
    },
    ...overrides,
  };
}

describe("cookie auth CSRF guard", () => {
  it("allows safe methods without an origin", () => {
    assert.doesNotThrow(() => assertSafeCookieAuthRequest(request({ method: "GET" })));
  });

  it("allows bearer-token writes without cookie CSRF requirements", () => {
    assert.doesNotThrow(() =>
      assertSafeCookieAuthRequest(
        request({
          headers: {
            authorization: "Bearer api-token",
            origin: "https://attacker.example",
          },
        }),
      ),
    );
  });

  it("allows cookie-auth writes from configured origins", () => {
    assert.doesNotThrow(() =>
      assertSafeCookieAuthRequest(
        request({
          headers: {
            origin: configuredOrigin,
          },
        }),
      ),
    );
  });

  it("allows cookie-auth writes from the canonical Vercel frontend", () => {
    assert.doesNotThrow(() =>
      assertSafeCookieAuthRequest(
        request({
          headers: {
            origin: "https://notsipbook.vercel.app",
          },
        }),
      ),
    );
  });

  it("rejects cookie-auth writes from untrusted origins", () => {
    assert.throws(
      () =>
        assertSafeCookieAuthRequest(
          request({
            headers: {
              origin: "https://attacker.example",
            },
          }),
        ),
      (error) => error instanceof AppError && error.statusCode === 403,
    );
  });

  it("rejects cookie-auth writes with no origin or referer", () => {
    assert.throws(
      () => assertSafeCookieAuthRequest(request()),
      (error) => error instanceof AppError && error.statusCode === 403,
    );
  });
});
