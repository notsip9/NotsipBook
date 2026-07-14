import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FastifyRequest } from "fastify";
import { buildAuditLogData, writeAuditLog } from "../backend/src/lib/audit-log";

describe("audit logging", () => {
  it("builds request-aware audit log data without requiring explicit actor context", () => {
    const request = {
      authUser: { sub: "actor-1" },
      ip: "203.0.113.5",
      headers: {
        "user-agent": "NotsipBook QA",
      },
    } as FastifyRequest;

    const data = buildAuditLogData({
      request,
      targetUserId: "target-1",
      action: "verification.application.reviewed",
      entityType: "verification_application",
      entityId: "application-1",
      metadata: {
        nextStatus: "APPROVED",
      },
    });

    assert.equal(data.actorId, "actor-1");
    assert.equal(data.targetUserId, "target-1");
    assert.equal(data.ipAddress, "203.0.113.5");
    assert.equal(data.userAgent, "NotsipBook QA");
    assert.deepEqual(data.metadata, { nextStatus: "APPROVED" });
  });

  it("persists audit records through the provided Prisma-compatible client", async () => {
    const created: unknown[] = [];
    const prisma = {
      auditLog: {
        create: async (args: unknown) => {
          created.push(args);
          return args;
        },
      },
    };

    await writeAuditLog(prisma, {
      actorId: "reviewer-1",
      targetUserId: "applicant-1",
      action: "verification.application.reviewed",
      entityType: "verification_application",
      entityId: "application-1",
    });

    assert.deepEqual(created, [
      {
        data: {
          actorId: "reviewer-1",
          targetUserId: "applicant-1",
          action: "verification.application.reviewed",
          entityType: "verification_application",
          entityId: "application-1",
          ipAddress: undefined,
          userAgent: undefined,
          metadata: {},
        },
      },
    ]);
  });
});
