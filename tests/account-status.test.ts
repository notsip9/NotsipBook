import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UserStatus } from "@prisma/client";
import { getAccountAccessState } from "../backend/src/lib/account-status";

const now = new Date("2026-07-29T12:00:00.000Z");

describe("account access state", () => {
  it("allows active accounts and blocks disabled accounts", () => {
    assert.equal(
      getAccountAccessState(
        { status: UserStatus.ACTIVE, suspendedUntil: null },
        now,
      ),
      "ALLOWED",
    );
    assert.equal(
      getAccountAccessState(
        { status: UserStatus.DISABLED, suspendedUntil: null },
        now,
      ),
      "BLOCKED",
    );
  });

  it("blocks indefinite and future suspensions", () => {
    assert.equal(
      getAccountAccessState(
        { status: UserStatus.SUSPENDED, suspendedUntil: null },
        now,
      ),
      "BLOCKED",
    );
    assert.equal(
      getAccountAccessState(
        {
          status: UserStatus.SUSPENDED,
          suspendedUntil: new Date("2026-07-30T12:00:00.000Z"),
        },
        now,
      ),
      "BLOCKED",
    );
  });

  it("reactivates suspensions after their exact expiry time", () => {
    assert.equal(
      getAccountAccessState(
        {
          status: UserStatus.SUSPENDED,
          suspendedUntil: new Date("2026-07-29T12:00:00.000Z"),
        },
        now,
      ),
      "REACTIVATE",
    );
  });
});
