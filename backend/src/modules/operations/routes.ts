import type { FastifyPluginAsync } from "fastify";
import {
  AgentKycStatus,
  AgentStatus,
  AgentTier,
  MediaProcessingStatus,
  ModerationStatus,
  Prisma,
  ReportStatus,
  StaffStatus,
  SupportTicketPriority,
  SupportTicketStatus,
  UserRole,
  UserStatus,
  WalletLedgerDirection,
  WalletOperationStatus,
  WalletOperationType,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { writeAuditLogSafe } from "../../lib/audit-log";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { createNotification } from "../../lib/notifications";
import {
  getOperationsAccess,
  operationsPermissions,
  userHasOperationsPermission,
  wouldRemoveLastActiveSuperAdmin,
} from "../../lib/operations-permissions";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import {
  adjustAgentWalletLiquidity,
  createAgentWalletOperation,
  getAgentOperationsDashboard,
  reverseAgentWalletOperation,
} from "../../lib/wallet-client";

const operationsWriteRateLimit = {
  max: 60,
  timeWindow: "1 minute",
} as const;

const STAFF_ROLES = new Set<UserRole>([
  UserRole.EMPLOYEE,
  UserRole.MODERATOR,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
]);

const userListSelect = {
  id: true,
  username: true,
  email: true,
  role: true,
  status: true,
  statusReason: true,
  suspendedUntil: true,
  accountType: true,
  verificationStatus: true,
  verifiedAt: true,
  profilePictureUrl: true,
  createdAt: true,
  lastActive: true,
  lastLogin: true,
  staffProfile: {
    select: {
      employeeCode: true,
      title: true,
      department: true,
      status: true,
      permissions: true,
    },
  },
  agentProfile: {
    select: {
      id: true,
      agentCode: true,
      businessName: true,
      shopName: true,
      tier: true,
      status: true,
      kycStatus: true,
    },
  },
  walletAccount: {
    select: {
      balanceNotsip: true,
    },
  },
} satisfies Prisma.UserSelect;

function employeeCode() {
  return `EMP-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

function agentCode() {
  return `NBA-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

function supportReference() {
  return `NBS-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

const customerSupportRateLimit = {
  max: 10,
  timeWindow: "1 minute",
} as const;

function serializeWalletOperation(operation: {
  amountNotsip: Prisma.Decimal;
  cashAmountRwf: Prisma.Decimal;
  feeNotsip: Prisma.Decimal;
  commissionNotsip: Prisma.Decimal;
}) {
  return {
    ...operation,
    amountNotsip: operation.amountNotsip.toFixed(2),
    cashAmountRwf: operation.cashAmountRwf.toFixed(2),
    feeNotsip: operation.feeNotsip.toFixed(2),
    commissionNotsip: operation.commissionNotsip.toFixed(2),
  };
}

async function resolveAgentId(
  fastify: Parameters<FastifyPluginAsync>[0],
  operatorId: string,
  requestedAgentId?: string,
) {
  const access = await getOperationsAccess(fastify.prisma, operatorId);
  if (!access) {
    throw forbidden();
  }

  if (access.role === UserRole.AGENT) {
    if (!access.agent?.id || (requestedAgentId && requestedAgentId !== access.agent.id)) {
      throw forbidden();
    }
    return access.agent.id;
  }

  if (!requestedAgentId) {
    throw badRequest("Select an agent account.");
  }
  return requestedAgentId;
}

async function emitWalletOperationUpdate(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    operation: {
      id: string;
      reference: string;
      type: string;
      customerId: string | null;
      agentId: string | null;
    };
    actorId: string;
  },
) {
  const agent = input.operation.agentId
    ? await fastify.prisma.agentProfile.findUnique({
        where: { id: input.operation.agentId },
        select: { userId: true },
      })
    : null;
  const userIds = [input.operation.customerId, agent?.userId].filter(
    (value): value is string => Boolean(value),
  );

  await Promise.all(
    userIds.map(async (userId) => {
      fastify.io.to(`user:${userId}`).emit("wallet_balance_updated", {
        operationId: input.operation.id,
        reference: input.operation.reference,
        type: input.operation.type,
      });
      await createNotification(fastify, {
        userId,
        actorId: input.actorId,
        type: "SYSTEM",
        data: {
          kind: "wallet_operation_completed",
          operationId: input.operation.id,
          reference: input.operation.reference,
          operationType: input.operation.type,
        },
      });
    }),
  );
}

const operationsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/operations/access",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => ({
      access: await getOperationsAccess(fastify.prisma, request.authUser!.sub),
    }),
  );

  fastify.get(
    "/operations/dashboard",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.dashboardView),
    },
    async (request) => {
      const access = await getOperationsAccess(fastify.prisma, request.authUser!.sub);
      if (!access) {
        throw forbidden();
      }
      if (access.role === UserRole.AGENT) {
        if (!access.agent?.id) {
          throw badRequest("Agent profile is not configured.");
        }
        return {
          mode: "agent",
          access,
          dashboard: await getAgentOperationsDashboard(access.agent.id),
        };
      }

      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const [
        users,
        activeUsers,
        agents,
        activeAgents,
        pendingVerification,
        openReports,
        openTickets,
        todayOperations,
        todayTotals,
        failedOutbox,
        failedMedia,
      ] = await Promise.all([
        fastify.prisma.user.count(),
        fastify.prisma.user.count({ where: { status: UserStatus.ACTIVE } }),
        fastify.prisma.agentProfile.count(),
        fastify.prisma.agentProfile.count({ where: { status: AgentStatus.ACTIVE } }),
        fastify.prisma.verificationApplication.count({ where: { status: "PENDING" } }),
        fastify.prisma.report.count({ where: { status: ReportStatus.OPEN } }),
        fastify.prisma.supportTicket.count({
          where: { status: { in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS] } },
        }),
        fastify.prisma.walletOperation.count({ where: { createdAt: { gte: startOfDay } } }),
        fastify.prisma.walletOperation.aggregate({
          where: {
            createdAt: { gte: startOfDay },
            type: { in: [WalletOperationType.CASH_IN, WalletOperationType.CASH_OUT] },
          },
          _sum: {
            amountNotsip: true,
            cashAmountRwf: true,
            commissionNotsip: true,
          },
        }),
        fastify.prisma.appOutboxEvent.count({ where: { status: "FAILED" } }),
        fastify.prisma.mediaObject.count({
          where: {
            processingStatus: MediaProcessingStatus.FAILED,
            deletedAt: null,
          },
        }),
      ]);

      return {
        mode: "staff",
        access,
        summary: {
          users,
          activeUsers,
          agents,
          activeAgents,
          pendingVerification,
          openReports,
          openTickets,
          todayOperations,
          todayAmountNotsip: todayTotals._sum.amountNotsip?.toFixed(2) ?? "0.00",
          todayCashRwf: todayTotals._sum.cashAmountRwf?.toFixed(2) ?? "0.00",
          todayCommissionNotsip: todayTotals._sum.commissionNotsip?.toFixed(2) ?? "0.00",
          failedOutbox,
          failedMedia,
        },
      };
    },
  );

  fastify.get(
    "/operations/users",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.usersView),
    },
    async (request) => {
      const query = z
        .object({
          q: z.string().max(120).optional(),
          role: z.nativeEnum(UserRole).optional(),
          status: z.nativeEnum(UserStatus).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const search = query.q?.trim();
      const where: Prisma.UserWhereInput = {
        role: query.role,
        status: query.status,
        ...(search
          ? {
              OR: [
                { username: { contains: search, mode: "insensitive" } },
                { email: { contains: search, mode: "insensitive" } },
                { agentProfile: { agentCode: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        fastify.prisma.user.findMany({
          where,
          select: userListSelect,
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          skip,
          take: limit,
        }),
        fastify.prisma.user.count({ where }),
      ]);

      return {
        items: items.map((user) => ({
          ...user,
          walletAccount: user.walletAccount
            ? { balanceNotsip: user.walletAccount.balanceNotsip.toFixed(2) }
            : null,
        })),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/operations/customers/lookup",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const allowed =
        (await userHasOperationsPermission(
          fastify.prisma,
          request.authUser!.sub,
          operationsPermissions.walletCashIn,
        )) ||
        (await userHasOperationsPermission(
          fastify.prisma,
          request.authUser!.sub,
          operationsPermissions.walletCashOut,
        ));
      if (!allowed) {
        throw forbidden();
      }

      const query = z.object({ q: z.string().trim().min(2).max(120) }).parse(request.query);
      const items = await fastify.prisma.user.findMany({
        where: {
          status: UserStatus.ACTIVE,
          OR: [
            { username: { contains: query.q, mode: "insensitive" } },
            { email: { contains: query.q, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          username: true,
          profilePictureUrl: true,
        },
        orderBy: { lastActive: "desc" },
        take: 10,
      });

      return { items };
    },
  );

  fastify.patch(
    "/operations/users/:id/role",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.rolesManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          role: z.nativeEnum(UserRole),
          title: z.string().max(120).nullable().optional(),
          department: z.string().max(120).nullable().optional(),
          permissions: z.array(z.string().max(120)).max(100).optional(),
        })
        .parse(request.body);
      const actorRole = request.authUser!.role;
      const target = await fastify.prisma.user.findUnique({
        where: { id: params.id },
        select: {
          id: true,
          role: true,
          agentProfile: { select: { id: true } },
          staffProfile: { select: { employeeCode: true } },
        },
      });
      if (!target) {
        throw notFound("User not found.");
      }
      if (
        (body.role === UserRole.SUPER_ADMIN || target.role === UserRole.SUPER_ADMIN) &&
        actorRole !== UserRole.SUPER_ADMIN
      ) {
        throw forbidden("Only a super administrator can manage super administrators.");
      }
      if (body.role === UserRole.AGENT && !target.agentProfile) {
        throw badRequest("Create an agent profile before assigning the agent role.");
      }
      if (target.role === UserRole.SUPER_ADMIN && body.role !== UserRole.SUPER_ADMIN) {
        const otherActiveSuperAdministrators = await fastify.prisma.user.count({
          where: {
            id: { not: target.id },
            role: UserRole.SUPER_ADMIN,
            status: UserStatus.ACTIVE,
          },
        });
        if (
          wouldRemoveLastActiveSuperAdmin({
            currentRole: target.role,
            nextRole: body.role,
            otherActiveSuperAdministrators,
          })
        ) {
          throw badRequest(
            "Assign another active super administrator before changing this role.",
          );
        }
      }

      await fastify.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: target.id },
          data: { role: body.role },
        });
        if (STAFF_ROLES.has(body.role)) {
          await tx.staffProfile.upsert({
            where: { userId: target.id },
            update: {
              title: body.title,
              department: body.department,
              permissions: body.permissions,
              status: StaffStatus.ACTIVE,
            },
            create: {
              userId: target.id,
              employeeCode: target.staffProfile?.employeeCode ?? employeeCode(),
              title: body.title,
              department: body.department,
              permissions: body.permissions ?? [],
            },
          });
        } else {
          await tx.staffProfile.deleteMany({ where: { userId: target.id } });
        }
        await tx.refreshSession.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: target.id,
        action: "operations.user.role.updated",
        entityType: "user",
        entityId: target.id,
        metadata: {
          previousRole: target.role,
          nextRole: body.role,
        },
      });
      return { success: true };
    },
  );

  fastify.patch(
    "/operations/users/:id/status",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.usersManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          status: z.nativeEnum(UserStatus),
          reason: z.string().min(3).max(500),
          suspendedUntil: z.coerce.date().nullable().optional(),
        })
        .parse(request.body);
      if (params.id === request.authUser!.sub && body.status !== UserStatus.ACTIVE) {
        throw badRequest("You cannot suspend or disable your own account.");
      }
      const target = await fastify.prisma.user.findUnique({
        where: { id: params.id },
        select: { id: true, status: true, role: true },
      });
      if (!target) {
        throw notFound("User not found.");
      }
      if (
        target.role === UserRole.SUPER_ADMIN &&
        request.authUser!.role !== UserRole.SUPER_ADMIN
      ) {
        throw forbidden();
      }
      const actionType =
        body.status === UserStatus.SUSPENDED
          ? "SUSPEND"
          : body.status === UserStatus.DISABLED
            ? "DISABLE"
            : target.status === UserStatus.SUSPENDED
              ? "UNSUSPEND"
              : "ENABLE";

      await fastify.prisma.$transaction([
        fastify.prisma.user.update({
          where: { id: target.id },
          data: {
            status: body.status,
            statusReason: body.status === UserStatus.ACTIVE ? null : body.reason,
            suspendedUntil:
              body.status === UserStatus.SUSPENDED ? body.suspendedUntil ?? null : null,
          },
        }),
        fastify.prisma.moderationAction.create({
          data: {
            actorId: request.authUser!.sub,
            targetUserId: target.id,
            type: actionType,
            reason: body.reason,
            expiresAt:
              body.status === UserStatus.SUSPENDED ? body.suspendedUntil ?? null : null,
          },
        }),
        ...(body.status !== UserStatus.ACTIVE
          ? [
              fastify.prisma.refreshSession.updateMany({
                where: { userId: target.id, revokedAt: null },
                data: { revokedAt: new Date() },
              }),
            ]
          : []),
      ]);
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: target.id,
        action: "operations.user.status.updated",
        entityType: "user",
        entityId: target.id,
        metadata: {
          previousStatus: target.status,
          nextStatus: body.status,
          reason: body.reason,
          suspendedUntil: body.suspendedUntil?.toISOString() ?? null,
        },
      });
      await createNotification(fastify, {
        userId: target.id,
        actorId: request.authUser!.sub,
        type: "SYSTEM",
        data: {
          kind: "account_status_updated",
          status: body.status,
          reason: body.reason,
        },
      });
      return { success: true };
    },
  );

  fastify.get(
    "/operations/agents",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.agentsView),
    },
    async (request) => {
      const query = z
        .object({
          q: z.string().max(120).optional(),
          status: z.nativeEnum(AgentStatus).optional(),
          kycStatus: z.nativeEnum(AgentKycStatus).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const search = query.q?.trim();
      const where: Prisma.AgentProfileWhereInput = {
        status: query.status,
        kycStatus: query.kycStatus,
        ...(search
          ? {
              OR: [
                { agentCode: { contains: search, mode: "insensitive" } },
                { businessName: { contains: search, mode: "insensitive" } },
                { shopName: { contains: search, mode: "insensitive" } },
                { user: { username: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        fastify.prisma.agentProfile.findMany({
          where,
          include: {
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                profilePictureUrl: true,
                status: true,
              },
            },
            commissionPlan: true,
            liquidityAccount: true,
            supervisorAgent: {
              select: {
                id: true,
                agentCode: true,
                businessName: true,
              },
            },
          },
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          skip,
          take: limit,
        }),
        fastify.prisma.agentProfile.count({ where }),
      ]);
      return {
        items: items.map((agent) => ({
          ...agent,
          liquidityAccount: agent.liquidityAccount
            ? {
                cashBalanceRwf: agent.liquidityAccount.cashBalanceRwf.toFixed(2),
                floatBalanceNotsip: agent.liquidityAccount.floatBalanceNotsip.toFixed(2),
              }
            : null,
        })),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.post(
    "/operations/agents",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.agentsManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          userId: z.string().uuid(),
          businessName: z.string().min(2).max(160),
          shopName: z.string().max(160).optional(),
          phoneNumber: z.string().max(40).optional(),
          countryCode: z.string().length(2).default("RW"),
          district: z.string().max(120).optional(),
          sector: z.string().max(120).optional(),
          cell: z.string().max(120).optional(),
          address: z.string().max(250).optional(),
          tier: z.nativeEnum(AgentTier).default(AgentTier.STANDARD),
          status: z.nativeEnum(AgentStatus).default(AgentStatus.PENDING),
          kycStatus: z.nativeEnum(AgentKycStatus).default(AgentKycStatus.UNVERIFIED),
          supervisorAgentId: z.string().uuid().optional(),
          commissionPlanId: z.string().uuid().optional(),
        })
        .parse(request.body);
      if (body.status === AgentStatus.ACTIVE && body.kycStatus !== AgentKycStatus.VERIFIED) {
        throw badRequest("Verify the agent before activating cash operations.");
      }
      const user = await fastify.prisma.user.findUnique({
        where: { id: body.userId },
        select: {
          id: true,
          agentProfile: { select: { id: true } },
        },
      });
      if (!user) {
        throw notFound("User not found.");
      }
      if (user.agentProfile) {
        throw badRequest("This user already has an agent profile.");
      }

      const agent = await fastify.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: { role: UserRole.AGENT },
        });
        return tx.agentProfile.create({
          data: {
            userId: user.id,
            agentCode: agentCode(),
            businessName: body.businessName,
            shopName: body.shopName,
            phoneNumber: body.phoneNumber,
            countryCode: body.countryCode.toUpperCase(),
            district: body.district,
            sector: body.sector,
            cell: body.cell,
            address: body.address,
            tier: body.tier,
            status: body.status,
            kycStatus: body.kycStatus,
            supervisorAgentId: body.supervisorAgentId,
            commissionPlanId: body.commissionPlanId,
            createdById: request.authUser!.sub,
            approvedAt: body.status === AgentStatus.ACTIVE ? new Date() : null,
            liquidityAccount: {
              create: {},
            },
          },
          include: {
            user: {
              select: { id: true, username: true, email: true },
            },
            liquidityAccount: true,
          },
        });
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: user.id,
        action: "operations.agent.created",
        entityType: "agent_profile",
        entityId: agent.id,
        metadata: {
          agentCode: agent.agentCode,
          status: agent.status,
          kycStatus: agent.kycStatus,
        },
      });
      return {
        agent: {
          ...agent,
          liquidityAccount: agent.liquidityAccount
            ? {
                cashBalanceRwf: agent.liquidityAccount.cashBalanceRwf.toFixed(2),
                floatBalanceNotsip: agent.liquidityAccount.floatBalanceNotsip.toFixed(2),
              }
            : null,
        },
      };
    },
  );

  fastify.patch(
    "/operations/agents/:id",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.agentsManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          businessName: z.string().min(2).max(160).optional(),
          shopName: z.string().max(160).nullable().optional(),
          phoneNumber: z.string().max(40).nullable().optional(),
          district: z.string().max(120).nullable().optional(),
          sector: z.string().max(120).nullable().optional(),
          cell: z.string().max(120).nullable().optional(),
          address: z.string().max(250).nullable().optional(),
          tier: z.nativeEnum(AgentTier).optional(),
          status: z.nativeEnum(AgentStatus).optional(),
          kycStatus: z.nativeEnum(AgentKycStatus).optional(),
          supervisorAgentId: z.string().uuid().nullable().optional(),
          commissionPlanId: z.string().uuid().nullable().optional(),
        })
        .parse(request.body);
      const existing = await fastify.prisma.agentProfile.findUnique({
        where: { id: params.id },
        select: { id: true, userId: true, status: true, kycStatus: true },
      });
      if (!existing) {
        throw notFound("Agent account not found.");
      }
      const nextStatus = body.status ?? existing.status;
      const nextKycStatus = body.kycStatus ?? existing.kycStatus;
      if (nextStatus === AgentStatus.ACTIVE && nextKycStatus !== AgentKycStatus.VERIFIED) {
        throw badRequest("Verify the agent before activating cash operations.");
      }
      const agent = await fastify.prisma.agentProfile.update({
        where: { id: existing.id },
        data: {
          ...body,
          approvedAt:
            nextStatus === AgentStatus.ACTIVE && existing.status !== AgentStatus.ACTIVE
              ? new Date()
              : undefined,
        },
        include: {
          user: {
            select: { id: true, username: true, email: true, status: true },
          },
          commissionPlan: true,
          liquidityAccount: true,
        },
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: existing.userId,
        action: "operations.agent.updated",
        entityType: "agent_profile",
        entityId: existing.id,
        metadata: {
          previousStatus: existing.status,
          nextStatus,
          previousKycStatus: existing.kycStatus,
          nextKycStatus,
        },
      });
      return {
        agent: {
          ...agent,
          liquidityAccount: agent.liquidityAccount
            ? {
                cashBalanceRwf: agent.liquidityAccount.cashBalanceRwf.toFixed(2),
                floatBalanceNotsip: agent.liquidityAccount.floatBalanceNotsip.toFixed(2),
              }
            : null,
        },
      };
    },
  );

  fastify.get(
    "/operations/agent-dashboard",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.dashboardView),
    },
    async (request) => {
      const query = z.object({ agentId: z.string().uuid().optional() }).parse(request.query);
      const resolvedAgentId = await resolveAgentId(
        fastify,
        request.authUser!.sub,
        query.agentId,
      );
      return getAgentOperationsDashboard(resolvedAgentId);
    },
  );

  for (const type of ["CASH_IN", "CASH_OUT"] as const) {
    const permission =
      type === "CASH_IN"
        ? operationsPermissions.walletCashIn
        : operationsPermissions.walletCashOut;
    fastify.post(
      `/operations/wallet/${type === "CASH_IN" ? "cash-in" : "cash-out"}`,
      {
        preHandler: fastify.authorizePermission(permission),
        config: { rateLimit: operationsWriteRateLimit },
      },
      async (request) => {
        const body = z
          .object({
            agentId: z.string().uuid().optional(),
            customerId: z.string().uuid(),
            clientRequestId: z.string().uuid(),
            amountNotsip: z.union([z.string(), z.number()]),
            cashAmountRwf: z.union([z.string(), z.number()]),
            externalReference: z.string().max(120).optional(),
            note: z.string().max(500).optional(),
          })
          .parse(request.body);
        const resolvedAgentId = await resolveAgentId(
          fastify,
          request.authUser!.sub,
          body.agentId,
        );
        const result = await createAgentWalletOperation({
          type,
          agentId: resolvedAgentId,
          customerId: body.customerId,
          initiatedById: request.authUser!.sub,
          clientRequestId: body.clientRequestId,
          amountNotsip: body.amountNotsip,
          cashAmountRwf: body.cashAmountRwf,
          externalReference: body.externalReference,
          note: body.note,
        });
        await emitWalletOperationUpdate(fastify, {
          operation: result.operation,
          actorId: request.authUser!.sub,
        });
        return result;
      },
    );
  }

  fastify.post(
    "/operations/wallet/liquidity-adjustments",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.walletAdjustLiquidity),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          agentId: z.string().uuid(),
          clientRequestId: z.string().uuid(),
          balanceType: z.enum(["CASH_RWF", "FLOAT_NOTSIP"]),
          direction: z.nativeEnum(WalletLedgerDirection),
          amount: z.union([z.string(), z.number()]),
          note: z.string().min(3).max(500),
        })
        .parse(request.body);
      const result = await adjustAgentWalletLiquidity({
        ...body,
        initiatedById: request.authUser!.sub,
      });
      await emitWalletOperationUpdate(fastify, {
        operation: result.operation,
        actorId: request.authUser!.sub,
      });
      return result;
    },
  );

  fastify.post(
    "/operations/wallet/operations/:id/reverse",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.walletReverse),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z.object({ reason: z.string().min(3).max(500) }).parse(request.body);
      const result = await reverseAgentWalletOperation({
        operationId: params.id,
        reversedById: request.authUser!.sub,
        reason: body.reason,
      });
      await emitWalletOperationUpdate(fastify, {
        operation: result.operation,
        actorId: request.authUser!.sub,
      });
      return result;
    },
  );

  fastify.get(
    "/operations/transactions",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.transactionsView),
    },
    async (request) => {
      const query = z
        .object({
          q: z.string().max(120).optional(),
          agentId: z.string().uuid().optional(),
          customerId: z.string().uuid().optional(),
          type: z.nativeEnum(WalletOperationType).optional(),
          status: z.nativeEnum(WalletOperationStatus).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const access = await getOperationsAccess(fastify.prisma, request.authUser!.sub);
      if (!access) {
        throw forbidden();
      }
      const effectiveAgentId =
        access.role === UserRole.AGENT
          ? await resolveAgentId(fastify, request.authUser!.sub, query.agentId)
          : query.agentId;
      const search = query.q?.trim();
      const where: Prisma.WalletOperationWhereInput = {
        agentId: effectiveAgentId,
        customerId: query.customerId,
        type: query.type,
        status: query.status,
        ...(search
          ? {
              OR: [
                { reference: { contains: search, mode: "insensitive" } },
                { externalReference: { contains: search, mode: "insensitive" } },
                { customer: { username: { contains: search, mode: "insensitive" } } },
                { agent: { agentCode: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      };
      const { page, limit, skip } = getPagination(query);
      const [items, total] = await Promise.all([
        fastify.prisma.walletOperation.findMany({
          where,
          include: {
            agent: {
              select: {
                id: true,
                agentCode: true,
                businessName: true,
                user: { select: { id: true, username: true } },
              },
            },
            customer: { select: { id: true, username: true } },
            initiatedBy: { select: { id: true, username: true, role: true } },
            reversal: { select: { id: true, reference: true, createdAt: true } },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.walletOperation.count({ where }),
      ]);
      return {
        items: items.map(serializeWalletOperation),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/operations/commission-plans",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.commissionsView),
    },
    async (request) => {
      const access = await getOperationsAccess(fastify.prisma, request.authUser!.sub);
      if (!access) {
        throw forbidden();
      }
      return {
        items: await fastify.prisma.commissionPlan.findMany({
          where:
            access.role === UserRole.AGENT && access.agent?.id
              ? {
                  agents: {
                    some: {
                      id: access.agent.id,
                    },
                  },
                }
              : undefined,
          orderBy: [{ active: "desc" }, { createdAt: "desc" }],
        }),
      };
    },
  );

  fastify.post(
    "/operations/commission-plans",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.commissionsManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          name: z.string().min(2).max(120),
          depositBps: z.number().int().min(0).max(10_000),
          withdrawalBps: z.number().int().min(0).max(10_000),
          active: z.boolean().default(true),
        })
        .parse(request.body);
      const plan = await fastify.prisma.commissionPlan.create({
        data: {
          ...body,
          createdById: request.authUser!.sub,
        },
      });
      await writeAuditLogSafe(fastify, {
        request,
        action: "operations.commission_plan.created",
        entityType: "commission_plan",
        entityId: plan.id,
        metadata: body,
      });
      return { plan };
    },
  );

  fastify.patch(
    "/operations/commission-plans/:id",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.commissionsManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          name: z.string().min(2).max(120).optional(),
          depositBps: z.number().int().min(0).max(10_000).optional(),
          withdrawalBps: z.number().int().min(0).max(10_000).optional(),
          active: z.boolean().optional(),
        })
        .parse(request.body);
      const plan = await fastify.prisma.commissionPlan.update({
        where: { id: params.id },
        data: body,
      });
      await writeAuditLogSafe(fastify, {
        request,
        action: "operations.commission_plan.updated",
        entityType: "commission_plan",
        entityId: plan.id,
        metadata: body,
      });
      return { plan };
    },
  );

  fastify.get(
    "/operations/commissions",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.commissionsView),
    },
    async (request) => {
      const query = z
        .object({
          agentId: z.string().uuid().optional(),
          status: z.enum(["PENDING", "PAID", "REVERSED"]).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const access = await getOperationsAccess(fastify.prisma, request.authUser!.sub);
      const effectiveAgentId =
        access?.role === UserRole.AGENT
          ? await resolveAgentId(fastify, request.authUser!.sub, query.agentId)
          : query.agentId;
      const where: Prisma.AgentCommissionEntryWhereInput = {
        agentId: effectiveAgentId,
        status: query.status,
      };
      const { page, limit, skip } = getPagination(query);
      const [items, total] = await Promise.all([
        fastify.prisma.agentCommissionEntry.findMany({
          where,
          include: {
            agent: {
              select: { id: true, agentCode: true, businessName: true },
            },
            operation: {
              select: { id: true, reference: true, type: true, createdAt: true },
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.agentCommissionEntry.count({ where }),
      ]);
      return {
        items: items.map((entry) => ({
          ...entry,
          amountNotsip: entry.amountNotsip.toFixed(2),
        })),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/operations/audit-logs",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.auditView),
    },
    async (request) => {
      const query = z
        .object({
          q: z.string().max(120).optional(),
          action: z.string().max(160).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const search = query.q?.trim();
      const where: Prisma.AuditLogWhereInput = {
        action: query.action ? { contains: query.action, mode: "insensitive" } : undefined,
        ...(search
          ? {
              OR: [
                { action: { contains: search, mode: "insensitive" } },
                { entityType: { contains: search, mode: "insensitive" } },
                { entityId: { contains: search, mode: "insensitive" } },
                { actor: { username: { contains: search, mode: "insensitive" } } },
                { targetUser: { username: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      };
      const { page, limit, skip } = getPagination(query);
      const [items, total] = await Promise.all([
        fastify.prisma.auditLog.findMany({
          where,
          include: {
            actor: { select: { id: true, username: true, role: true } },
            targetUser: { select: { id: true, username: true } },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.auditLog.count({ where }),
      ]);
      return { items, meta: buildPaginationMeta(total, page, limit) };
    },
  );

  fastify.get(
    "/operations/reports",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.reportsView),
    },
    async (request) => {
      const query = z
        .object({
          status: z.nativeEnum(ReportStatus).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const where = { status: query.status };
      const [items, total] = await Promise.all([
        fastify.prisma.report.findMany({
          where,
          include: {
            reporter: {
              select: { id: true, username: true, profilePictureUrl: true },
            },
            reported: {
              select: {
                id: true,
                username: true,
                profilePictureUrl: true,
                status: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.report.count({ where }),
      ]);
      return { items, meta: buildPaginationMeta(total, page, limit) };
    },
  );

  fastify.patch(
    "/operations/reports/:id",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.moderationManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z.object({ status: z.nativeEnum(ReportStatus) }).parse(request.body);
      const report = await fastify.prisma.report.update({
        where: { id: params.id },
        data: { status: body.status },
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: report.reportedId,
        action: "operations.report.reviewed",
        entityType: "report",
        entityId: report.id,
        metadata: { status: report.status },
      });
      return { report };
    },
  );

  fastify.get(
    "/operations/media-review",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.moderationManage),
    },
    async (request) => {
      const query = z
        .object({
          status: z.nativeEnum(ModerationStatus).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const where: Prisma.MediaObjectWhereInput = {
        moderationStatus: query.status,
        deletedAt: null,
      };
      const [items, total] = await Promise.all([
        fastify.prisma.mediaObject.findMany({
          where,
          select: {
            id: true,
            purpose: true,
            mimeType: true,
            sizeBytes: true,
            publicUrl: true,
            thumbnailUrl: true,
            processingStatus: true,
            moderationStatus: true,
            createdAt: true,
            owner: {
              select: { id: true, username: true },
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.mediaObject.count({ where }),
      ]);
      return { items, meta: buildPaginationMeta(total, page, limit) };
    },
  );

  fastify.patch(
    "/operations/media-review/:id",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.moderationManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z.object({ status: z.nativeEnum(ModerationStatus) }).parse(request.body);
      const media = await fastify.prisma.mediaObject.update({
        where: { id: params.id },
        data: { moderationStatus: body.status },
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: media.ownerId,
        action: "operations.media.moderated",
        entityType: "media_object",
        entityId: media.id,
        metadata: { status: media.moderationStatus },
      });
      return { media };
    },
  );

  // Customer-facing support endpoints are separate from moderation and staff operations.
  fastify.get(
    "/support/tickets",
    { preHandler: fastify.authenticate, config: { rateLimit: customerSupportRateLimit } },
    async (request) => {
      const userId = request.authUser!.sub;
      const query = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query);
      const items = await fastify.prisma.supportTicket.findMany({
        where: { customerId: userId },
        include: {
          messages: {
            where: { internal: false },
            include: { author: { select: { id: true, username: true, role: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { updatedAt: "desc" },
        take: query.limit,
      });
      return { items };
    },
  );

  fastify.post(
    "/support/tickets",
    { preHandler: fastify.authenticate, config: { rateLimit: customerSupportRateLimit } },
    async (request) => {
      const body = z.object({
        subject: z.string().trim().min(3).max(180),
        description: z.string().trim().min(3).max(4000),
        category: z.string().trim().min(2).max(80).default("General"),
      }).parse(request.body);
      const userId = request.authUser!.sub;
      const ticket = await fastify.prisma.supportTicket.create({
        data: {
          reference: supportReference(),
          createdById: userId,
          customerId: userId,
          subject: body.subject,
          description: body.description,
          category: body.category,
          priority: SupportTicketPriority.NORMAL,
        },
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: userId,
        action: "customer.support.created",
        entityType: "support_ticket",
        entityId: ticket.id,
        metadata: { reference: ticket.reference, category: ticket.category },
      });
      return { ticket };
    },
  );

  fastify.get(
    "/support/tickets/:id",
    { preHandler: fastify.authenticate, config: { rateLimit: customerSupportRateLimit } },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const ticket = await fastify.prisma.supportTicket.findFirst({
        where: { id: params.id, customerId: request.authUser!.sub },
        include: {
          messages: {
            where: { internal: false },
            include: { author: { select: { id: true, username: true, role: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
      });
      if (!ticket) throw notFound("Support ticket not found.");
      return { ticket };
    },
  );

  fastify.post(
    "/support/tickets/:id/messages",
    { preHandler: fastify.authenticate, config: { rateLimit: customerSupportRateLimit } },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z.object({ body: z.string().trim().min(1).max(4000) }).parse(request.body);
      const userId = request.authUser!.sub;
      const ticket = await fastify.prisma.supportTicket.findFirst({
        where: { id: params.id, customerId: userId },
        select: { id: true, status: true, reference: true },
      });
      if (!ticket) throw notFound("Support ticket not found.");
      if (ticket.status === SupportTicketStatus.RESOLVED || ticket.status === SupportTicketStatus.CLOSED) {
        throw badRequest("This support ticket is closed. Open a new request if you still need help.");
      }
      const message = await fastify.prisma.supportTicketMessage.create({
        data: { ticketId: ticket.id, authorId: userId, body: body.body, internal: false },
        select: { id: true, ticketId: true, authorId: true, body: true, internal: true, createdAt: true },
      });
      await fastify.prisma.supportTicket.update({
        where: { id: ticket.id },
        data: { status: SupportTicketStatus.OPEN, resolvedAt: null },
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: userId,
        action: "customer.support.message.created",
        entityType: "support_ticket",
        entityId: ticket.id,
        metadata: { reference: ticket.reference },
      });
      return { message };
    },
  );

  fastify.get(
    "/operations/support",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.supportManage),
    },
    async (request) => {
      const query = z
        .object({
          status: z.nativeEnum(SupportTicketStatus).optional(),
          priority: z.nativeEnum(SupportTicketPriority).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const access = await getOperationsAccess(fastify.prisma, request.authUser!.sub);
      const where: Prisma.SupportTicketWhereInput = {
        status: query.status,
        priority: query.priority,
        ...(access?.role === UserRole.AGENT
          ? { createdById: request.authUser!.sub }
          : {}),
      };
      const { page, limit, skip } = getPagination(query);
      const [items, total] = await Promise.all([
        fastify.prisma.supportTicket.findMany({
          where,
          include: {
            createdBy: { select: { id: true, username: true, role: true } },
            customer: { select: { id: true, username: true } },
            assignedTo: { select: { id: true, username: true } },
            messages: {
              where:
                access?.role === UserRole.AGENT
                  ? {
                      internal: false,
                    }
                  : undefined,
              include: {
                author: { select: { id: true, username: true, role: true } },
              },
              orderBy: { createdAt: "asc" },
            },
          },
          orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
          skip,
          take: limit,
        }),
        fastify.prisma.supportTicket.count({ where }),
      ]);
      return { items, meta: buildPaginationMeta(total, page, limit) };
    },
  );

  fastify.post(
    "/support/request",
    {
      preHandler: fastify.authenticate,
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          subject: z.string().min(3).max(180),
          description: z.string().min(3).max(4000),
          category: z.string().min(2).max(80),
          priority: z.nativeEnum(SupportTicketPriority).default(SupportTicketPriority.NORMAL),
        })
        .parse(request.body);

      const ticket = await fastify.prisma.supportTicket.create({
        data: {
          reference: supportReference(),
          createdById: request.authUser!.sub,
          customerId: request.authUser!.sub,
          subject: body.subject,
          description: body.description,
          category: body.category,
          priority: body.priority,
        },
      });

      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: request.authUser!.sub,
        action: "support.ticket.created",
        entityType: "support_ticket",
        entityId: ticket.id,
        metadata: { reference: ticket.reference, priority: ticket.priority },
      });

      return { ticket };
    },
  );

  fastify.post(
    "/operations/support",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.supportManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          customerId: z.string().uuid().optional(),
          subject: z.string().min(3).max(180),
          description: z.string().min(3).max(4000),
          category: z.string().min(2).max(80),
          priority: z.nativeEnum(SupportTicketPriority).default(SupportTicketPriority.NORMAL),
        })
        .parse(request.body);
      const ticket = await fastify.prisma.supportTicket.create({
        data: {
          reference: supportReference(),
          createdById: request.authUser!.sub,
          customerId: body.customerId,
          subject: body.subject,
          description: body.description,
          category: body.category,
          priority: body.priority,
        },
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: body.customerId,
        action: "operations.support.created",
        entityType: "support_ticket",
        entityId: ticket.id,
        metadata: { reference: ticket.reference, priority: ticket.priority },
      });
      return { ticket };
    },
  );

  fastify.patch(
    "/operations/support/:id",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.supportManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          status: z.nativeEnum(SupportTicketStatus).optional(),
          priority: z.nativeEnum(SupportTicketPriority).optional(),
          assignedToId: z.string().uuid().nullable().optional(),
        })
        .parse(request.body);
      const access = await getOperationsAccess(fastify.prisma, request.authUser!.sub);
      if (access?.role === UserRole.AGENT) {
        throw forbidden();
      }
      const ticket = await fastify.prisma.supportTicket.update({
        where: { id: params.id },
        data: {
          ...body,
          resolvedAt:
            body.status === SupportTicketStatus.RESOLVED ||
            body.status === SupportTicketStatus.CLOSED
              ? new Date()
              : body.status
                ? null
                : undefined,
        },
      });
      await writeAuditLogSafe(fastify, {
        request,
        targetUserId: ticket.customerId,
        action: "operations.support.updated",
        entityType: "support_ticket",
        entityId: ticket.id,
        metadata: body,
      });
      return { ticket };
    },
  );

  fastify.post(
    "/operations/support/:id/messages",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.supportManage),
      config: { rateLimit: operationsWriteRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          body: z.string().min(1).max(4000),
          internal: z.boolean().default(false),
        })
        .parse(request.body);
      const access = await getOperationsAccess(fastify.prisma, request.authUser!.sub);
      const ticket = await fastify.prisma.supportTicket.findUnique({
        where: { id: params.id },
        select: { id: true, createdById: true, customerId: true },
      });
      if (!ticket) {
        throw notFound("Support ticket not found.");
      }
      if (access?.role === UserRole.AGENT && ticket.createdById !== request.authUser!.sub) {
        throw forbidden();
      }
      if (access?.role === UserRole.AGENT && body.internal) {
        throw forbidden();
      }
      const message = await fastify.prisma.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorId: request.authUser!.sub,
          body: body.body,
          internal: body.internal,
        },
      });
      await fastify.prisma.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status:
            access?.role === UserRole.AGENT
              ? SupportTicketStatus.IN_PROGRESS
              : SupportTicketStatus.WAITING_CUSTOMER,
        },
      });
      return { message };
    },
  );

  fastify.get(
    "/operations/system-health",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.systemHealthView),
    },
    async () => {
      const [
        activeOutbox,
        failedOutbox,
        pendingMedia,
        failedMedia,
        openTickets,
        openReports,
        activeSessions,
      ] = await Promise.all([
        fastify.prisma.appOutboxEvent.count({
          where: { status: { in: ["PENDING", "PROCESSING"] } },
        }),
        fastify.prisma.appOutboxEvent.count({ where: { status: "FAILED" } }),
        fastify.prisma.mediaObject.count({
          where: {
            processingStatus: MediaProcessingStatus.PENDING,
            deletedAt: null,
            NOT: {
              processingMetadata: {
                path: ["uploadPending"],
                equals: true,
              },
            },
          },
        }),
        fastify.prisma.mediaObject.count({
          where: { processingStatus: MediaProcessingStatus.FAILED, deletedAt: null },
        }),
        fastify.prisma.supportTicket.count({
          where: { status: { in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS] } },
        }),
        fastify.prisma.report.count({ where: { status: ReportStatus.OPEN } }),
        fastify.prisma.refreshSession.count({
          where: { revokedAt: null, expiresAt: { gt: new Date() } },
        }),
      ]);
      return {
        database: { status: "ready" },
        queues: { activeOutbox, failedOutbox },
        media: { pending: pendingMedia, failed: failedMedia },
        operations: { openTickets, openReports, activeSessions },
      };
    },
  );

  fastify.get(
    "/operations/analytics",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.analyticsView),
    },
    async () => {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const [usersByRole, operationsByType, operationTotals, newUsers, newAgents] =
        await Promise.all([
          fastify.prisma.user.groupBy({
            by: ["role"],
            _count: { _all: true },
          }),
          fastify.prisma.walletOperation.groupBy({
            by: ["type"],
            where: { createdAt: { gte: since } },
            _count: { _all: true },
            _sum: {
              amountNotsip: true,
              cashAmountRwf: true,
              commissionNotsip: true,
            },
          }),
          fastify.prisma.walletOperation.aggregate({
            where: { createdAt: { gte: since } },
            _sum: {
              amountNotsip: true,
              cashAmountRwf: true,
              commissionNotsip: true,
            },
          }),
          fastify.prisma.user.count({ where: { createdAt: { gte: since } } }),
          fastify.prisma.agentProfile.count({ where: { createdAt: { gte: since } } }),
        ]);
      return {
        periodDays: 30,
        newUsers,
        newAgents,
        usersByRole: usersByRole.map((entry) => ({
          role: entry.role,
          count: entry._count._all,
        })),
        operationsByType: operationsByType.map((entry) => ({
          type: entry.type,
          count: entry._count._all,
          amountNotsip: entry._sum.amountNotsip?.toFixed(2) ?? "0.00",
          cashAmountRwf: entry._sum.cashAmountRwf?.toFixed(2) ?? "0.00",
          commissionNotsip: entry._sum.commissionNotsip?.toFixed(2) ?? "0.00",
        })),
        totals: {
          amountNotsip: operationTotals._sum.amountNotsip?.toFixed(2) ?? "0.00",
          cashAmountRwf: operationTotals._sum.cashAmountRwf?.toFixed(2) ?? "0.00",
          commissionNotsip: operationTotals._sum.commissionNotsip?.toFixed(2) ?? "0.00",
        },
      };
    },
  );
};

export default operationsRoutes;
