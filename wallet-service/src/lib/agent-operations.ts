import {
  AgentKycStatus,
  AgentStatus,
  Prisma,
  UserStatus,
  WalletLedgerDirection,
  WalletOperationStatus,
  WalletOperationType,
  type AgentLiquidityBalanceType,
  type PrismaClient,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import { badRequest, conflict, notFound } from "../../../backend/src/lib/errors";
import { writeAuditLog } from "../../../backend/src/lib/audit-log";

const MIN_OPERATION_AMOUNT = new Prisma.Decimal("0.01");
const MAX_OPERATION_AMOUNT = new Prisma.Decimal("9999999999999999.99");

function decimalAmount(rawValue: unknown, label: string) {
  try {
    const amount = new Prisma.Decimal(String(rawValue));
    if (!amount.isFinite() || amount.lt(MIN_OPERATION_AMOUNT) || amount.gt(MAX_OPERATION_AMOUNT)) {
      throw new Error("invalid");
    }
    return amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  } catch {
    throw badRequest(`Enter a valid ${label} greater than zero.`);
  }
}

function operationReference(prefix: string) {
  return `${prefix}-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}

export function calculateCommissionAmount(amount: Prisma.Decimal, basisPoints: number) {
  if (!Number.isInteger(basisPoints) || basisPoints <= 0) {
    return new Prisma.Decimal(0);
  }
  return amount
    .mul(basisPoints)
    .div(10_000)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function cashOperationMatchesRequest(
  operation: {
    type: WalletOperationType;
    agentId: string | null;
    customerId: string | null;
    amountNotsip: Prisma.Decimal;
    cashAmountRwf: Prisma.Decimal;
  },
  request: {
    type: "CASH_IN" | "CASH_OUT";
    agentId: string;
    customerId: string;
    amountNotsip: Prisma.Decimal;
    cashAmountRwf: Prisma.Decimal;
  },
) {
  const requestedType =
    request.type === "CASH_IN" ? WalletOperationType.CASH_IN : WalletOperationType.CASH_OUT;
  return (
    operation.type === requestedType &&
    operation.agentId === request.agentId &&
    operation.customerId === request.customerId &&
    operation.amountNotsip.equals(request.amountNotsip) &&
    operation.cashAmountRwf.equals(request.cashAmountRwf)
  );
}

export function liquidityAdjustmentMatchesRequest(
  operation: {
    type: WalletOperationType;
    agentId: string | null;
    amountNotsip: Prisma.Decimal;
    cashAmountRwf: Prisma.Decimal;
    metadata: unknown;
  },
  request: {
    agentId: string;
    balanceType: AgentLiquidityBalanceType;
    direction: WalletLedgerDirection;
    amount: Prisma.Decimal;
  },
) {
  const isFloat = request.balanceType === "FLOAT_NOTSIP";
  const metadata =
    operation.metadata && typeof operation.metadata === "object" && !Array.isArray(operation.metadata)
      ? (operation.metadata as Record<string, unknown>)
      : {};
  return (
    operation.type ===
      (isFloat ? WalletOperationType.FLOAT_ADJUSTMENT : WalletOperationType.CASH_ADJUSTMENT) &&
    operation.agentId === request.agentId &&
    String(metadata.balanceType) === request.balanceType &&
    String(metadata.direction) === request.direction &&
    (isFloat ? operation.amountNotsip.equals(request.amount) : operation.cashAmountRwf.equals(request.amount))
  );
}

function serializeOperation(operation: {
  id: string;
  reference: string;
  type: WalletOperationType;
  status: WalletOperationStatus;
  agentId: string | null;
  customerId: string | null;
  initiatedById: string;
  originalOperationId: string | null;
  amountNotsip: Prisma.Decimal;
  cashAmountRwf: Prisma.Decimal;
  feeNotsip: Prisma.Decimal;
  commissionNotsip: Prisma.Decimal;
  externalReference: string | null;
  note: string | null;
  reversedAt: Date | null;
  createdAt: Date;
}) {
  return {
    ...operation,
    amountNotsip: operation.amountNotsip.toFixed(2),
    cashAmountRwf: operation.cashAmountRwf.toFixed(2),
    feeNotsip: operation.feeNotsip.toFixed(2),
    commissionNotsip: operation.commissionNotsip.toFixed(2),
  };
}

async function requireOperationalAgent(prisma: PrismaClient, agentId: string) {
  const agent = await prisma.agentProfile.findUnique({
    where: { id: agentId },
    include: {
      commissionPlan: true,
      user: {
        select: {
          id: true,
          username: true,
          status: true,
        },
      },
    },
  });

  if (!agent) {
    throw notFound("Agent account not found.");
  }
  if (agent.status !== AgentStatus.ACTIVE || agent.user.status !== UserStatus.ACTIVE) {
    throw badRequest("This agent account is not active.");
  }
  if (agent.kycStatus !== AgentKycStatus.VERIFIED) {
    throw badRequest("This agent must complete verification before processing cash operations.");
  }

  return agent;
}

export async function getAgentOperationsDashboard(prisma: PrismaClient, agentId: string) {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [agent, operationTotals, pendingCommission, recentOperations] = await Promise.all([
    prisma.agentProfile.findUnique({
      where: { id: agentId },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            profilePictureUrl: true,
          },
        },
        commissionPlan: true,
        liquidityAccount: true,
      },
    }),
    prisma.walletOperation.groupBy({
      by: ["type"],
      where: {
        agentId,
        createdAt: {
          gte: startOfDay,
        },
      },
      _count: {
        _all: true,
      },
      _sum: {
        amountNotsip: true,
        cashAmountRwf: true,
        commissionNotsip: true,
      },
    }),
    prisma.agentCommissionEntry.aggregate({
      where: {
        agentId,
        status: "PENDING",
      },
      _sum: {
        amountNotsip: true,
      },
    }),
    prisma.walletOperation.findMany({
      where: { agentId },
      include: {
        customer: {
          select: {
            id: true,
            username: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  if (!agent) {
    throw notFound("Agent account not found.");
  }

  return {
    agent: {
      id: agent.id,
      agentCode: agent.agentCode,
      businessName: agent.businessName,
      shopName: agent.shopName,
      tier: agent.tier,
      status: agent.status,
      kycStatus: agent.kycStatus,
      user: agent.user,
      liquidity: {
        cashBalanceRwf: agent.liquidityAccount?.cashBalanceRwf.toFixed(2) ?? "0.00",
        floatBalanceNotsip: agent.liquidityAccount?.floatBalanceNotsip.toFixed(2) ?? "0.00",
      },
      commissionPlan: agent.commissionPlan
        ? {
            id: agent.commissionPlan.id,
            name: agent.commissionPlan.name,
            depositBps: agent.commissionPlan.depositBps,
            withdrawalBps: agent.commissionPlan.withdrawalBps,
          }
        : null,
    },
    today: operationTotals.map((entry) => ({
      type: entry.type,
      count: entry._count._all,
      amountNotsip: entry._sum.amountNotsip?.toFixed(2) ?? "0.00",
      cashAmountRwf: entry._sum.cashAmountRwf?.toFixed(2) ?? "0.00",
      commissionNotsip: entry._sum.commissionNotsip?.toFixed(2) ?? "0.00",
    })),
    pendingCommissionNotsip: pendingCommission._sum.amountNotsip?.toFixed(2) ?? "0.00",
    recentOperations: recentOperations.map((operation) => ({
      ...serializeOperation(operation),
      customer: operation.customer,
    })),
  };
}

export async function createAgentCashOperation(
  prisma: PrismaClient,
  input: {
    type: "CASH_IN" | "CASH_OUT";
    agentId: string;
    customerId: string;
    initiatedById: string;
    clientRequestId: string;
    amountNotsip: unknown;
    cashAmountRwf: unknown;
    externalReference?: string;
    note?: string;
  },
) {
  const amountNotsip = decimalAmount(input.amountNotsip, "NotsipBooks amount");
  const cashAmountRwf = decimalAmount(input.cashAmountRwf, "cash amount");
  const existingRequest = await prisma.walletOperation.findUnique({
    where: {
      initiatedById_clientRequestId: {
        initiatedById: input.initiatedById,
        clientRequestId: input.clientRequestId,
      },
    },
    include: {
      customer: {
        select: {
          id: true,
          username: true,
        },
      },
      customerWallet: true,
      agent: {
        include: {
          liquidityAccount: true,
        },
      },
    },
  });
  if (existingRequest) {
    if (
      !cashOperationMatchesRequest(existingRequest, {
        type: input.type,
        agentId: input.agentId,
        customerId: input.customerId,
        amountNotsip,
        cashAmountRwf,
      })
    ) {
      throw conflict("This operation request was already used for different transaction details.");
    }
    if (!existingRequest.customer || !existingRequest.customerWallet || !existingRequest.agent?.liquidityAccount) {
      throw conflict("The previous operation could not be reconciled.");
    }
    return {
      operation: serializeOperation(existingRequest),
      customer: existingRequest.customer,
      customerWallet: {
        id: existingRequest.customerWallet.id,
        balanceNotsip: existingRequest.customerWallet.balanceNotsip.toFixed(2),
      },
      agentLiquidity: {
        cashBalanceRwf: existingRequest.agent.liquidityAccount.cashBalanceRwf.toFixed(2),
        floatBalanceNotsip: existingRequest.agent.liquidityAccount.floatBalanceNotsip.toFixed(2),
      },
    };
  }
  const agent = await requireOperationalAgent(prisma, input.agentId);
  const customer = await prisma.user.findFirst({
    where: {
      id: input.customerId,
      status: UserStatus.ACTIVE,
    },
    select: {
      id: true,
      username: true,
    },
  });
  if (!customer) {
    throw notFound("Customer account not found.");
  }

  const commissionBps =
    input.type === "CASH_IN"
      ? agent.commissionPlan?.depositBps ?? 0
      : agent.commissionPlan?.withdrawalBps ?? 0;
  const commissionNotsip = calculateCommissionAmount(amountNotsip, commissionBps);
  const type = input.type === "CASH_IN" ? WalletOperationType.CASH_IN : WalletOperationType.CASH_OUT;
  const reference = operationReference(input.type === "CASH_IN" ? "NBCI" : "NBCO");

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const customerWallet = await tx.walletAccount.upsert({
      where: { userId: customer.id },
      update: {},
      create: { userId: customer.id },
    });
    const liquidityAccount = await tx.agentLiquidityAccount.upsert({
      where: { agentId: agent.id },
      update: {},
      create: { agentId: agent.id },
    });

    let customerDirection: WalletLedgerDirection;
    let customerEntryType: "EXTERNAL_DEPOSIT" | "EXTERNAL_WITHDRAWAL";

    if (type === WalletOperationType.CASH_IN) {
      const updatedLiquidity = await tx.agentLiquidityAccount.updateMany({
        where: {
          id: liquidityAccount.id,
          floatBalanceNotsip: {
            gte: amountNotsip,
          },
        },
        data: {
          floatBalanceNotsip: {
            decrement: amountNotsip,
          },
          cashBalanceRwf: {
            increment: cashAmountRwf,
          },
        },
      });
      if (updatedLiquidity.count !== 1) {
        throw badRequest("The agent does not have enough float for this deposit.");
      }

      await tx.walletAccount.update({
        where: { id: customerWallet.id },
        data: {
          balanceNotsip: {
            increment: amountNotsip,
          },
        },
      });
      customerDirection = WalletLedgerDirection.CREDIT;
      customerEntryType = "EXTERNAL_DEPOSIT";
    } else {
      const debitedCustomer = await tx.walletAccount.updateMany({
        where: {
          id: customerWallet.id,
          balanceNotsip: {
            gte: amountNotsip,
          },
        },
        data: {
          balanceNotsip: {
            decrement: amountNotsip,
          },
        },
      });
      if (debitedCustomer.count !== 1) {
        throw badRequest("The customer does not have enough NotsipBooks for this withdrawal.");
      }

      const updatedLiquidity = await tx.agentLiquidityAccount.updateMany({
        where: {
          id: liquidityAccount.id,
          cashBalanceRwf: {
            gte: cashAmountRwf,
          },
        },
        data: {
          floatBalanceNotsip: {
            increment: amountNotsip,
          },
          cashBalanceRwf: {
            decrement: cashAmountRwf,
          },
        },
      });
      if (updatedLiquidity.count !== 1) {
        throw badRequest("The agent does not have enough cash for this withdrawal.");
      }
      customerDirection = WalletLedgerDirection.DEBIT;
      customerEntryType = "EXTERNAL_WITHDRAWAL";
    }

    const [nextCustomerWallet, nextLiquidityAccount] = await Promise.all([
      tx.walletAccount.findUniqueOrThrow({ where: { id: customerWallet.id } }),
      tx.agentLiquidityAccount.findUniqueOrThrow({ where: { id: liquidityAccount.id } }),
    ]);
    const operation = await tx.walletOperation.create({
      data: {
        reference,
        type,
        agentId: agent.id,
        customerId: customer.id,
        customerWalletId: customerWallet.id,
        initiatedById: input.initiatedById,
        clientRequestId: input.clientRequestId,
        amountNotsip,
        cashAmountRwf,
        commissionNotsip,
        externalReference: input.externalReference?.trim() || null,
        note: input.note?.trim() || null,
        metadata: {
          agentCode: agent.agentCode,
          commissionBps,
        },
      },
    });

    await tx.walletLedgerEntry.create({
      data: {
        walletAccountId: customerWallet.id,
        operationId: operation.id,
        direction: customerDirection,
        entryType: customerEntryType,
        amountNotsip,
        balanceAfter: nextCustomerWallet.balanceNotsip,
        metadata: {
          reference,
          agentId: agent.id,
          agentCode: agent.agentCode,
          cashAmountRwf: cashAmountRwf.toFixed(2),
        },
      },
    });
    await tx.agentLiquidityEntry.createMany({
      data: [
        {
          agentId: agent.id,
          operationId: operation.id,
          balanceType: "FLOAT_NOTSIP",
          direction:
            type === WalletOperationType.CASH_IN
              ? WalletLedgerDirection.DEBIT
              : WalletLedgerDirection.CREDIT,
          entryType: type,
          amount: amountNotsip,
          balanceAfter: nextLiquidityAccount.floatBalanceNotsip,
          metadata: { reference, customerId: customer.id },
        },
        {
          agentId: agent.id,
          operationId: operation.id,
          balanceType: "CASH_RWF",
          direction:
            type === WalletOperationType.CASH_IN
              ? WalletLedgerDirection.CREDIT
              : WalletLedgerDirection.DEBIT,
          entryType: type,
          amount: cashAmountRwf,
          balanceAfter: nextLiquidityAccount.cashBalanceRwf,
          metadata: { reference, customerId: customer.id },
        },
      ],
    });
    if (commissionNotsip.gt(0)) {
      await tx.agentCommissionEntry.create({
        data: {
          agentId: agent.id,
          operationId: operation.id,
          amountNotsip: commissionNotsip,
          metadata: {
            reference,
            basisPoints: commissionBps,
          },
        },
      });
    }
    await writeAuditLog(tx, {
      actorId: input.initiatedById,
      targetUserId: customer.id,
      action: `wallet.agent.${input.type.toLowerCase()}.completed`,
      entityType: "wallet_operation",
      entityId: operation.id,
      metadata: {
        reference,
        agentId: agent.id,
        amountNotsip: amountNotsip.toFixed(2),
        cashAmountRwf: cashAmountRwf.toFixed(2),
        commissionNotsip: commissionNotsip.toFixed(2),
      },
    });

      return {
        operation,
        customerWallet: nextCustomerWallet,
        liquidityAccount: nextLiquidityAccount,
      };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return createAgentCashOperation(prisma, input);
    }
    throw error;
  }

  return {
    operation: serializeOperation(result.operation),
    customer,
    customerWallet: {
      id: result.customerWallet.id,
      balanceNotsip: result.customerWallet.balanceNotsip.toFixed(2),
    },
    agentLiquidity: {
      cashBalanceRwf: result.liquidityAccount.cashBalanceRwf.toFixed(2),
      floatBalanceNotsip: result.liquidityAccount.floatBalanceNotsip.toFixed(2),
    },
  };
}

export async function adjustAgentLiquidity(
  prisma: PrismaClient,
  input: {
    agentId: string;
    initiatedById: string;
    clientRequestId: string;
    balanceType: AgentLiquidityBalanceType;
    direction: WalletLedgerDirection;
    amount: unknown;
    note: string;
  },
) {
  const amount = decimalAmount(input.amount, "adjustment amount");
  const existingRequest = await prisma.walletOperation.findUnique({
    where: {
      initiatedById_clientRequestId: {
        initiatedById: input.initiatedById,
        clientRequestId: input.clientRequestId,
      },
    },
    include: {
      agent: {
        include: {
          liquidityAccount: true,
        },
      },
    },
  });
  if (existingRequest) {
    if (
      !liquidityAdjustmentMatchesRequest(existingRequest, {
        agentId: input.agentId,
        balanceType: input.balanceType,
        direction: input.direction,
        amount,
      })
    ) {
      throw conflict("This operation request was already used for different transaction details.");
    }
    if (!existingRequest.agent?.liquidityAccount) {
      throw conflict("The previous operation could not be reconciled.");
    }
    return {
      operation: serializeOperation(existingRequest),
      agentLiquidity: {
        cashBalanceRwf: existingRequest.agent.liquidityAccount.cashBalanceRwf.toFixed(2),
        floatBalanceNotsip: existingRequest.agent.liquidityAccount.floatBalanceNotsip.toFixed(2),
      },
    };
  }
  const agent = await prisma.agentProfile.findUnique({
    where: { id: input.agentId },
    select: {
      id: true,
      agentCode: true,
    },
  });
  if (!agent) {
    throw notFound("Agent account not found.");
  }

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const liquidityAccount = await tx.agentLiquidityAccount.upsert({
      where: { agentId: agent.id },
      update: {},
      create: { agentId: agent.id },
    });
      const isCredit = input.direction === WalletLedgerDirection.CREDIT;
      const isFloat = input.balanceType === "FLOAT_NOTSIP";
      const updated = await tx.agentLiquidityAccount.updateMany({
      where: {
        id: liquidityAccount.id,
        ...(!isCredit && isFloat
          ? { floatBalanceNotsip: { gte: amount } }
          : !isCredit
            ? { cashBalanceRwf: { gte: amount } }
            : {}),
      },
      data: isFloat
        ? {
            floatBalanceNotsip: isCredit ? { increment: amount } : { decrement: amount },
          }
        : {
            cashBalanceRwf: isCredit ? { increment: amount } : { decrement: amount },
          },
    });
      if (updated.count !== 1) {
        throw badRequest(`The agent does not have enough ${isFloat ? "float" : "cash"} for that adjustment.`);
      }

      const nextLiquidity = await tx.agentLiquidityAccount.findUniqueOrThrow({
        where: { id: liquidityAccount.id },
      });
      const operation = await tx.walletOperation.create({
        data: {
          reference: operationReference(isFloat ? "NBFA" : "NBCA"),
          type: isFloat ? WalletOperationType.FLOAT_ADJUSTMENT : WalletOperationType.CASH_ADJUSTMENT,
          agentId: agent.id,
          initiatedById: input.initiatedById,
          clientRequestId: input.clientRequestId,
          amountNotsip: isFloat ? amount : new Prisma.Decimal(0),
          cashAmountRwf: isFloat ? new Prisma.Decimal(0) : amount,
          note: input.note.trim(),
          metadata: {
            balanceType: input.balanceType,
            direction: input.direction,
            agentCode: agent.agentCode,
          },
        },
      });
      await tx.agentLiquidityEntry.create({
        data: {
          agentId: agent.id,
          operationId: operation.id,
          balanceType: input.balanceType,
          direction: input.direction,
          entryType: isFloat ? "FLOAT_ALLOCATION" : "CASH_ADJUSTMENT",
          amount,
          balanceAfter: isFloat ? nextLiquidity.floatBalanceNotsip : nextLiquidity.cashBalanceRwf,
          metadata: {
            reference: operation.reference,
            note: input.note.trim(),
          },
        },
      });
      await writeAuditLog(tx, {
        actorId: input.initiatedById,
        action: "wallet.agent.liquidity.adjusted",
        entityType: "wallet_operation",
        entityId: operation.id,
        metadata: {
          reference: operation.reference,
          agentId: agent.id,
          balanceType: input.balanceType,
          direction: input.direction,
          amount: amount.toFixed(2),
        },
      });

      return {
        operation,
        liquidity: nextLiquidity,
      };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return adjustAgentLiquidity(prisma, input);
    }
    throw error;
  }

  return {
    operation: serializeOperation(result.operation),
    agentLiquidity: {
      cashBalanceRwf: result.liquidity.cashBalanceRwf.toFixed(2),
      floatBalanceNotsip: result.liquidity.floatBalanceNotsip.toFixed(2),
    },
  };
}

export async function reverseAgentCashOperation(
  prisma: PrismaClient,
  input: {
    operationId: string;
    reversedById: string;
    reason: string;
  },
) {
  const existing = await prisma.walletOperation.findUnique({
    where: { id: input.operationId },
    include: {
      commissionEntry: true,
      reversal: {
        select: {
          id: true,
        },
      },
    },
  });
  if (!existing) {
    throw notFound("Wallet operation not found.");
  }
  if (existing.status !== WalletOperationStatus.COMPLETED || existing.reversal) {
    throw conflict("This wallet operation has already been reversed.");
  }
  if (
    existing.type !== WalletOperationType.CASH_IN &&
    existing.type !== WalletOperationType.CASH_OUT
  ) {
    throw badRequest("Only completed cash-in and cash-out operations can be reversed.");
  }
  if (!existing.agentId || !existing.customerWalletId || !existing.customerId) {
    throw badRequest("This wallet operation does not contain the required financial links.");
  }
  const agentId = existing.agentId;
  const customerId = existing.customerId;
  const customerWalletId = existing.customerWalletId;

  const result = await prisma.$transaction(async (tx) => {
    const marked = await tx.walletOperation.updateMany({
      where: {
        id: existing.id,
        status: WalletOperationStatus.COMPLETED,
        reversal: null,
      },
      data: {
        status: WalletOperationStatus.REVERSED,
        reversedById: input.reversedById,
        reversedAt: new Date(),
      },
    });
    if (marked.count !== 1) {
      throw conflict("This wallet operation has already been reversed.");
    }

    const liquidity = await tx.agentLiquidityAccount.findUnique({
      where: { agentId },
    });
    if (!liquidity) {
      throw badRequest("The agent liquidity account is unavailable.");
    }

    let customerDirection: WalletLedgerDirection;
    if (existing.type === WalletOperationType.CASH_IN) {
      const customerDebit = await tx.walletAccount.updateMany({
        where: {
          id: customerWalletId,
          balanceNotsip: {
            gte: existing.amountNotsip,
          },
        },
        data: {
          balanceNotsip: {
            decrement: existing.amountNotsip,
          },
        },
      });
      if (customerDebit.count !== 1) {
        throw badRequest("The customer balance is too low to reverse this deposit.");
      }
      const liquidityUpdate = await tx.agentLiquidityAccount.updateMany({
        where: {
          id: liquidity.id,
          cashBalanceRwf: {
            gte: existing.cashAmountRwf,
          },
        },
        data: {
          floatBalanceNotsip: {
            increment: existing.amountNotsip,
          },
          cashBalanceRwf: {
            decrement: existing.cashAmountRwf,
          },
        },
      });
      if (liquidityUpdate.count !== 1) {
        throw badRequest("The agent cash balance is too low to reverse this deposit.");
      }
      customerDirection = WalletLedgerDirection.DEBIT;
    } else {
      const liquidityUpdate = await tx.agentLiquidityAccount.updateMany({
        where: {
          id: liquidity.id,
          floatBalanceNotsip: {
            gte: existing.amountNotsip,
          },
        },
        data: {
          floatBalanceNotsip: {
            decrement: existing.amountNotsip,
          },
          cashBalanceRwf: {
            increment: existing.cashAmountRwf,
          },
        },
      });
      if (liquidityUpdate.count !== 1) {
        throw badRequest("The agent float is too low to reverse this withdrawal.");
      }
      await tx.walletAccount.update({
        where: { id: customerWalletId },
        data: {
          balanceNotsip: {
            increment: existing.amountNotsip,
          },
        },
      });
      customerDirection = WalletLedgerDirection.CREDIT;
    }

    const [nextCustomerWallet, nextLiquidity] = await Promise.all([
      tx.walletAccount.findUniqueOrThrow({ where: { id: customerWalletId } }),
      tx.agentLiquidityAccount.findUniqueOrThrow({ where: { id: liquidity.id } }),
    ]);
    const reversal = await tx.walletOperation.create({
      data: {
        reference: operationReference("NBR"),
        type: WalletOperationType.REVERSAL,
        agentId,
        customerId,
        customerWalletId,
        initiatedById: input.reversedById,
        originalOperationId: existing.id,
        amountNotsip: existing.amountNotsip,
        cashAmountRwf: existing.cashAmountRwf,
        commissionNotsip: existing.commissionNotsip,
        note: input.reason.trim(),
        metadata: {
          originalReference: existing.reference,
          originalType: existing.type,
        },
      },
    });
    await tx.walletLedgerEntry.create({
      data: {
        walletAccountId: customerWalletId,
        operationId: reversal.id,
        direction: customerDirection,
        entryType: "REVERSAL",
        amountNotsip: existing.amountNotsip,
        balanceAfter: nextCustomerWallet.balanceNotsip,
        metadata: {
          reference: reversal.reference,
          originalReference: existing.reference,
        },
      },
    });
    await tx.agentLiquidityEntry.createMany({
      data: [
        {
          agentId,
          operationId: reversal.id,
          balanceType: "FLOAT_NOTSIP",
          direction:
            existing.type === WalletOperationType.CASH_IN
              ? WalletLedgerDirection.CREDIT
              : WalletLedgerDirection.DEBIT,
          entryType: "REVERSAL",
          amount: existing.amountNotsip,
          balanceAfter: nextLiquidity.floatBalanceNotsip,
          metadata: { reference: reversal.reference, originalReference: existing.reference },
        },
        {
          agentId,
          operationId: reversal.id,
          balanceType: "CASH_RWF",
          direction:
            existing.type === WalletOperationType.CASH_IN
              ? WalletLedgerDirection.DEBIT
              : WalletLedgerDirection.CREDIT,
          entryType: "REVERSAL",
          amount: existing.cashAmountRwf,
          balanceAfter: nextLiquidity.cashBalanceRwf,
          metadata: { reference: reversal.reference, originalReference: existing.reference },
        },
      ],
    });
    if (existing.commissionEntry) {
      await tx.agentCommissionEntry.update({
        where: { id: existing.commissionEntry.id },
        data: {
          status: "REVERSED",
          metadata: {
            reference: existing.reference,
            reversalReference: reversal.reference,
          },
        },
      });
    }
    await writeAuditLog(tx, {
      actorId: input.reversedById,
      targetUserId: customerId,
      action: "wallet.agent.operation.reversed",
      entityType: "wallet_operation",
      entityId: reversal.id,
      metadata: {
        reference: reversal.reference,
        originalOperationId: existing.id,
        originalReference: existing.reference,
        reason: input.reason.trim(),
      },
    });

    return {
      reversal,
      customerWallet: nextCustomerWallet,
      liquidity: nextLiquidity,
    };
  });

  return {
    operation: serializeOperation(result.reversal),
    customerWallet: {
      id: result.customerWallet.id,
      balanceNotsip: result.customerWallet.balanceNotsip.toFixed(2),
    },
    agentLiquidity: {
      cashBalanceRwf: result.liquidity.cashBalanceRwf.toFixed(2),
      floatBalanceNotsip: result.liquidity.floatBalanceNotsip.toFixed(2),
    },
  };
}
