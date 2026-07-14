import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Prisma } from "@prisma/client";

type AuditLogClient = {
  auditLog: {
    create(args: { data: Prisma.AuditLogUncheckedCreateInput }): Promise<unknown>;
  };
};

type AuditLogInput = {
  request?: FastifyRequest;
  actorId?: string | null;
  targetUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
};

function getHeaderValue(value: string | string[] | undefined) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

export function buildAuditLogData(input: AuditLogInput): Prisma.AuditLogUncheckedCreateInput {
  return {
    actorId: input.actorId ?? input.request?.authUser?.sub ?? null,
    targetUserId: input.targetUserId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    ipAddress: input.request?.ip,
    userAgent: getHeaderValue(input.request?.headers["user-agent"]),
    metadata: input.metadata ?? {},
  };
}

export async function writeAuditLog(prisma: AuditLogClient, input: AuditLogInput) {
  return prisma.auditLog.create({
    data: buildAuditLogData(input),
  });
}

export async function writeAuditLogSafe(fastify: FastifyInstance, input: AuditLogInput) {
  try {
    await writeAuditLog(fastify.prisma, input);
  } catch (error) {
    fastify.log.warn(
      {
        error,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
      },
      "Unable to write audit log.",
    );
  }
}
