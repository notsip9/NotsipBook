import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APPLICATION_STATUSES,
  applicationTransitions,
  canTransitionApplication,
} from "../backend/src/lib/recruitment";

describe("recruitment application pipeline", () => {
  it("only moves applications forward through the defined stages", () => {
    assert.equal(canTransitionApplication("pending", "reviewed"), true);
    assert.equal(canTransitionApplication("pending", "shortlisted"), false);
    assert.equal(canTransitionApplication("reviewed", "shortlisted"), true);
    assert.equal(canTransitionApplication("shortlisted", "trial"), true);
    assert.equal(canTransitionApplication("trial", "hired"), true);
  });

  it("allows rejection from every stage before hire", () => {
    for (const status of ["pending", "reviewed", "shortlisted", "trial"] as const) {
      assert.equal(canTransitionApplication(status, "rejected"), true);
    }
  });

  it("treats hired and rejected as terminal states", () => {
    assert.deepEqual(applicationTransitions.hired, []);
    assert.deepEqual(applicationTransitions.rejected, []);

    for (const target of APPLICATION_STATUSES) {
      assert.equal(canTransitionApplication("hired", target), false);
      assert.equal(canTransitionApplication("rejected", target), false);
    }
  });

  it("rejects unknown status values", () => {
    assert.equal(canTransitionApplication("pending", "onboarded"), false);
    assert.equal(canTransitionApplication("unknown", "reviewed"), false);
  });
});
