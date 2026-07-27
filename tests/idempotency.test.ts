import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runIdempotentCreate } from "../backend/src/lib/idempotency";

describe("idempotent create recovery", () => {
  it("returns a newly created value on the first request", async () => {
    const result = await runIdempotentCreate({
      create: async () => ({ id: "new-record" }),
      findExisting: async () => null,
    });

    assert.deepEqual(result, {
      value: { id: "new-record" },
      created: true,
    });
  });

  it("recovers the existing value when concurrent requests hit a unique constraint", async () => {
    const result = await runIdempotentCreate({
      create: async () => {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      },
      findExisting: async () => ({ id: "existing-record" }),
    });

    assert.deepEqual(result, {
      value: { id: "existing-record" },
      created: false,
    });
  });

  it("does not hide unrelated database failures", async () => {
    const databaseError = Object.assign(new Error("Database unavailable"), { code: "P1001" });

    await assert.rejects(
      runIdempotentCreate({
        create: async () => {
          throw databaseError;
        },
        findExisting: async () => ({ id: "existing-record" }),
      }),
      databaseError,
    );
  });
});
