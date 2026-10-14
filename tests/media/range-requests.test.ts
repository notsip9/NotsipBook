import assert from "node:assert/strict";
import test from "node:test";
import { parseRangeHeader } from "../../backend/src/modules/storage/routes";

test("parses open-ended and bounded byte ranges", () => {
  assert.deepEqual(parseRangeHeader("bytes=5-9", 20), { start: 5, end: 9 });
  assert.deepEqual(parseRangeHeader("bytes=5-", 20), { start: 5, end: 19 });
});

test("parses suffix byte ranges and clamps suffixes to object size", () => {
  assert.deepEqual(parseRangeHeader("bytes=-4", 20), { start: 16, end: 19 });
  assert.deepEqual(parseRangeHeader("bytes=-40", 20), { start: 0, end: 19 });
});

test("rejects malformed and unsatisfiable ranges", () => {
  assert.equal(parseRangeHeader("bytes=-0", 20), "invalid");
  assert.equal(parseRangeHeader("bytes=20-", 20), "invalid");
  assert.equal(parseRangeHeader("bytes=9-4", 20), "invalid");
  assert.equal(parseRangeHeader("items=0-2", 20), "invalid");
});

test("returns null when no range was requested", () => {
  assert.equal(parseRangeHeader(undefined, 20), null);
});
