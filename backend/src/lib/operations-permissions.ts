import { AgentStatus, StaffStatus, UserRole, UserStatus, type PrismaClient } from "@prisma/client";

export const operationsPermissions = {
  dashboardView: "operations.dashboard.view",
  analyticsView: "operations.analytics.view",
  usersView: "operations.users.view",
  usersManage: "operations.users.manage",
  rolesManage: "operations.roles.manage",
  agentsView: "operations.agents.view",
  agentsManage: "operations.agents.manage",
  walletView: "operations.wallet.view",
  walletCashIn: "operations.wallet.cash_in",
  walletCashOut: "operations.wallet.cash_out",
  walletAdjustLiquidity: "operations.wallet.adjust_liquidity",
  walletReverse: "operations.wallet.reverse",
  treasuryView: "operations.treasury.view",
  treasuryManage: "operations.treasury.manage",
  transactionsView: "operations.transactions.view",
  commissionsView: "operations.commissions.view",
  commissionsManage: "operations.commissions.manage",
  verificationReview: "operations.verification.review",
  moderationManage: "operations.moderation.manage",
  reportsView: "operations.reports.view",
  supportManage: "operations.support.manage",
  recruitmentView: "operations.recruitment.view",
  recruitmentManage: "operations.recruitment.manage",
  systemHealthView: "operations.system_health.view",
  auditView: "operations.audit.view",
  platformView: "operations.platform.view",
  platformManage: "operations.platform.manage",
} as const;

export type OperationsPermission = (typeof operationsPermissions)[keyof typeof operationsPermissions];

const allPermissions = Object.values(operationsPermissions);

const permissionsByRole: Record<UserRole, readonly OperationsPermission[]> = {
  USER: [],
  AGENT: [
    operationsPermissions.dashboardView,
    operationsPermissions.walletView,
    operationsPermissions.walletCashIn,
    operationsPermissions.walletCashOut,
    operationsPermissions.transactionsView,
    operationsPermissions.commissionsView,
    operationsPermissions.supportManage,
  ],
  EMPLOYEE: [
    operationsPermissions.dashboardView,
    operationsPermissions.analyticsView,
    operationsPermissions.usersView,
    operationsPermissions.agentsView,
    operationsPermissions.walletView,
    operationsPermissions.walletCashIn,
    operationsPermissions.walletCashOut,
    operationsPermissions.treasuryView,
    operationsPermissions.treasuryManage,
    operationsPermissions.transactionsView,
    operationsPermissions.commissionsView,
    operationsPermissions.verificationReview,
    operationsPermissions.moderationManage,
    operationsPermissions.reportsView,
    operationsPermissions.supportManage,
    operationsPermissions.recruitmentView,
    operationsPermissions.recruitmentManage,
    operationsPermissions.systemHealthView,
    operationsPermissions.auditView,
  ],
  MODERATOR: [
    operationsPermissions.dashboardView,
    operationsPermissions.usersView,
    operationsPermissions.verificationReview,
    operationsPermissions.moderationManage,
    operationsPermissions.treasuryView,
    operationsPermissions.reportsView,
    operationsPermissions.supportManage,
    operationsPermissions.auditView,
  ],
  ADMIN: allPermissions,
  SUPER_ADMIN: allPermissions,
};

export function getRolePermissions(role: UserRole) {
  return permissionsByRole[role];
}

export function wouldRemoveLastActiveSuperAdmin(input: {
  currentRole: UserRole;
  nextRole: UserRole;
  otherActiveSuperAdministrators: number;
}) {
  return (
    input.currentRole === UserRole.SUPER_ADMIN &&
    input.nextRole !== UserRole.SUPER_ADMIN &&
    input.otherActiveSuperAdministrators === 0
  );
}

export async function getOperationsAccess(prisma: PrismaClient, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      status: true,
      staffProfile: {
        select: {
          status: true,
          permissions: true,
        },
      },
      agentProfile: {
        select: {
          id: true,
          agentCode: true,
          status: true,
          kycStatus: true,
          tier: true,
        },
      },
    },
  });

  if (!user || user.status !== UserStatus.ACTIVE) {
    return null;
  }

  const staffEnabled = !user.staffProfile || user.staffProfile.status === StaffStatus.ACTIVE;
  const agentEnabled = user.role !== UserRole.AGENT || user.agentProfile?.status === AgentStatus.ACTIVE;
  const customPermissions = staffEnabled ? user.staffProfile?.permissions ?? [] : [];
  const effectivePermissions = new Set<OperationsPermission>(getRolePermissions(user.role));

  for (const permission of customPermissions) {
    if (allPermissions.includes(permission as OperationsPermission)) {
      effectivePermissions.add(permission as OperationsPermission);
    }
  }

  return {
    role: user.role,
    staffEnabled,
    agentEnabled,
    agent: user.agentProfile,
    permissions: [...effectivePermissions],
  };
}

export async function userHasOperationsPermission(
  prisma: PrismaClient,
  userId: string,
  permission: OperationsPermission,
) {
  const access = await getOperationsAccess(prisma, userId);
  if (!access || !access.staffEnabled || !access.permissions.includes(permission)) {
    return false;
  }

  if (
    access.role === UserRole.AGENT &&
    (permission === operationsPermissions.walletCashIn ||
      permission === operationsPermissions.walletCashOut) &&
    !access.agentEnabled
  ) {
    return false;
  }

  return true;
}
