import { UserStatus, type PrismaClient } from "@prisma/client";

export type AccountStatusSnapshot = {
  id: string;
  status: UserStatus;
  suspendedUntil: Date | null;
};

export type AccountAccessState = "ALLOWED" | "BLOCKED" | "REACTIVATE";

export function getAccountAccessState(
  account: Pick<AccountStatusSnapshot, "status" | "suspendedUntil">,
  now = new Date(),
): AccountAccessState {
  if (account.status === UserStatus.ACTIVE) {
    return "ALLOWED";
  }
  if (account.status === UserStatus.DISABLED) {
    return "BLOCKED";
  }
  if (!account.suspendedUntil || account.suspendedUntil.getTime() > now.getTime()) {
    return "BLOCKED";
  }
  return "REACTIVATE";
}

export async function ensureAccountAccessAllowed(
  prisma: PrismaClient,
  account: AccountStatusSnapshot,
  now = new Date(),
) {
  const state = getAccountAccessState(account, now);
  if (state === "ALLOWED") {
    return { allowed: true, reactivated: false } as const;
  }
  if (state === "BLOCKED") {
    return { allowed: false, reactivated: false } as const;
  }

  const reactivated = await prisma.user.updateMany({
    where: {
      id: account.id,
      status: UserStatus.SUSPENDED,
      suspendedUntil: {
        lte: now,
      },
    },
    data: {
      status: UserStatus.ACTIVE,
      statusReason: null,
      suspendedUntil: null,
    },
  });
  if (reactivated.count === 1) {
    return { allowed: true, reactivated: true } as const;
  }

  const current = await prisma.user.findUnique({
    where: { id: account.id },
    select: {
      status: true,
      suspendedUntil: true,
    },
  });
  return {
    allowed: Boolean(current && getAccountAccessState(current, now) === "ALLOWED"),
    reactivated: false,
  } as const;
}
