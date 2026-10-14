import assert from "node:assert/strict";
import test from "node:test";
import { redactSensitiveQueryValues, serializeRequestForLogs } from "../../backend/src/lib/request-log-redaction";

test("redacts media and password-reset tokens while retaining route context", () => {
  const url = redactSensitiveQueryValues("/storage/notsipbook/reel/video.mp4?nb_media_token=do-not-log&quality=720&resetToken=also-secret");
  assert.equal(url, "/storage/notsipbook/reel/video.mp4?nb_media_token=%5BREDACTED%5D&quality=720&resetToken=%5BREDACTED%5D");
  assert.ok(!url?.includes("do-not-log"));
  assert.ok(!url?.includes("also-secret"));
});

test("keeps ordinary URLs unchanged when there is no sensitive query", () => {
  assert.equal(redactSensitiveQueryValues("/v1/posts?page=2&limit=20"), "/v1/posts?page=2&limit=20");
  assert.equal(redactSensitiveQueryValues("/health"), "/health");
  assert.equal(redactSensitiveQueryValues(undefined), undefined);
});

test("request serializer does not include headers or raw sensitive query values", () => {
  const logged = serializeRequestForLogs({
    id: "req-test",
    method: "GET",
    url: "/storage/file.mp4?nb_media_token=secret-value",
    hostname: "example.test",
    remoteAddress: "127.0.0.1",
    remotePort: 1234,
  });
  assert.equal(logged.url, "/storage/file.mp4?nb_media_token=%5BREDACTED%5D");
  assert.ok(!JSON.stringify(logged).includes("secret-value"));
  assert.ok(!("headers" in logged));
});
