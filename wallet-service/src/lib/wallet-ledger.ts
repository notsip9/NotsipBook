import { Prisma, type PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { badRequest, forbidden, notFound } from "../../../backend/src/lib/errors";
import { enqueueWalletOutboxJob } from "../../../backend/src/lib/queues";
import { hashPassword, verifyPassword } from "../../../backend/src/lib/security";
import { hasBlockBetween } from "../../../backend/src/lib/social";
import { materializeWalletTransferMessage } from "../../../backend/src/lib/wallet-materializer";
import { writeAuditLog } from "../../../backend/src/lib/audit-log";
import { env } from "../../../backend/src/lib/env";

const ZERO_DECIMAL = new Prisma.Decimal("0.00");
const DEVELOPMENT_STARTER_BALANCE = new Prisma.Decimal("1000.00");
const MIN_TRANSFER_AMOUNT = new Prisma.Decimal("0.01");
const MAX_TRANSFER_AMOUNT = new Prisma.Decimal("9999999999999999.99");
const TRANSFER_PIN_PATTERN = /^\d{6}$/;
const PLATFORM_FEE_BPS = 10; // 0.1%

type PrismaLike = PrismaClient | Prisma.TransactionClient;

function decimal(value: Prisma.Decimal | string | number) {
  if (value instanceof Prisma.Decimal) {
    return value;
  }

  return new Prisma.Decimal(value);
}

function buildWalletSummary(wallet: {
  id: string;
  balanceNotsip: Prisma.Decimal;
  transferPinHash: string | null;
  transferPinSetAt: Date | null;
}) {
  return {
    id: wallet.id,
    balanceNotsip: wallet.balanceNotsip.toFixed(2),
    balanceNotsipText: wallet.balanceNotsip.toFixed(2),
    transferPinConfigured: Boolean(wallet.transferPinHash),
    transferPinSetAt: wallet.transferPinSetAt,
  };
}

function buildWalletStatus(wallet: {
  transferPinHash: string | null;
  transferPinSetAt: Date | null;
}) {
  return {
    transferPinConfigured: Boolean(wallet.transferPinHash),
    transferPinSetAt: wallet.transferPinSetAt,
  };
}

function parseTransferAmount(rawAmount: unknown) {
  try {
    const amount = new Prisma.Decimal(String(rawAmount));
    if (!amount.isFinite() || amount.lt(MIN_TRANSFER_AMOUNT) || amount.gt(MAX_TRANSFER_AMOUNT)) {
      throw new Error("invalid");
    }

    return amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  } catch {
    throw badRequest("Enter a valid NotsipBooks amount greater than zero.");
  }
}

function assertTransferPinFormat(pin: string) {
  if (!TRANSFER_PIN_PATTERN.test(pin)) {
    throw badRequest("Transfer PIN must be exactly 6 digits.");
  }
}

export async function ensureWalletAccount(prisma: PrismaLike, userId: string) {
  return prisma.walletAccount.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      balanceNotsip: process.env.NODE_ENV === "production" ? ZERO_DECIMAL : DEVELOPMENT_STARTER_BALANCE,
    },
  });
}

export async function getWalletSummary(prisma: PrismaClient, userId: string) {
  const wallet = await ensureWalletAccount(prisma, userId);
  const recentTransfers = await prisma.walletTransfer.findMany({
    where: {
      OR: [{ senderId: userId }, { recipientId: userId }],
    },
    include: {
      sender: {
        select: {
          id: true,
          username: true,
          profilePictureUrl: true,
        },
      },
      recipient: {
        select: {
          id: true,
          username: true,
          profilePictureUrl: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 8,
  });

  return {
    wallet: buildWalletSummary(wallet),
    recentTransfers: recentTransfers.map((transfer) => ({
      id: transfer.id,
      reference: transfer.reference,
      amountNotsip: transfer.amountNotsip.toFixed(2),
      amountNotsipText: transfer.amountNotsip.toFixed(2),
      direction: transfer.senderId === userId ? "OUTGOING" : "INCOMING",
      peer: transfer.senderId === userId ? transfer.recipient : transfer.sender,
      chatId: transfer.chatId,
      createdAt: transfer.createdAt,
      note: transfer.note,
    })),
  };
}

export async function getWalletStatus(prisma: PrismaClient, userId: string) {
  const wallet = await ensureWalletAccount(prisma, userId);

  return {
    wallet: buildWalletStatus(wallet),
  };
}

export async function setWalletTransferPin(
  prisma: PrismaClient,
  input: {
    userId: string;
    pin: string;
    confirmPin?: string;
    currentPin?: string;
  },
) {
  const pin = String(input.pin ?? "");
  const confirmPin = typeof input.confirmPin === "string" ? input.confirmPin : undefined;
  const currentPin = typeof input.currentPin === "string" ? input.currentPin : undefined;

  assertTransferPinFormat(pin);
  const wallet = await ensureWalletAccount(prisma, input.userId);

  if (wallet.transferPinHash) {
    if (!currentPin) {
      throw badRequest("Enter your current 6-digit transfer PIN to change it.");
    }

    assertTransferPinFormat(currentPin);
    const currentPinMatches = await verifyPassword(wallet.transferPinHash, currentPin);
    if (!currentPinMatches) {
      throw forbidden("That transfer PIN is incorrect.");
    }
  } else if (!confirmPin || pin !== confirmPin) {
    throw badRequest("Confirm the same 6-digit transfer PIN to continue.");
  }

  const transferPinHash = await hashPassword(pin);
  const updatedWallet = await prisma.walletAccount.update({
    where: { id: wallet.id },
    data: {
      transferPinHash,
      transferPinSetAt: new Date(),
    },
  });

  return {
    wallet: buildWalletSummary(updatedWallet),
  };
}

export async function unlockWalletSummary(
  prisma: PrismaClient,
  input: {
    userId: string;
    pin: string;
  },
) {
  assertTransferPinFormat(input.pin);
  const wallet = await ensureWalletAccount(prisma, input.userId);

  if (!wallet.transferPinHash) {
    throw badRequest("Create your 6-digit wallet PIN before opening your wallet.");
  }

  const pinMatches = await verifyPassword(wallet.transferPinHash, input.pin);
  if (!pinMatches) {
    throw forbidden("That 6-digit wallet PIN is incorrect.");
  }

  return getWalletSummary(prisma, input.userId);
}

export async function createChatWalletTransfer(
  prisma: PrismaClient,
  input: {
    senderId: string;
    chatId: string;
    amount: unknown;
    pin: string;
    clientRequestId?: string | null;
  },
) {
  assertTransferPinFormat(input.pin);
  const amount = parseTransferAmount(input.amount);
  const chat = await prisma.chat.findFirst({
    where: {
      id: input.chatId,
      members: {
        some: {
          userId: input.senderId,
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
              profilePictureUrl: true,
            },
          },
        },
      },
    },
  });

  if (!chat) {
    throw notFound("Conversation not found.");
  }

  if (chat.type !== "PRIVATE") {
    throw badRequest("NotsipBooks can only be sent inside direct one-to-one chats.");
  }

  const recipientMember = chat.members.find((member) => member.userId !== input.senderId);
  if (!recipientMember) {
    throw badRequest("This conversation does not have a valid recipient.");
  }

  if (await hasBlockBetween(prisma, input.senderId, recipientMember.userId)) {
    throw forbidden("You cannot send NotsipBooks in a blocked conversation.");
  }

  const senderWallet = await ensureWalletAccount(prisma, input.senderId);
  const recipientWallet = await ensureWalletAccount(prisma, recipientMember.userId);

  if (!senderWallet.transferPinHash) {
    throw badRequest("Create your 6-digit transfer PIN before sending NotsipBooks.");
  }

  const pinMatches = await verifyPassword(senderWallet.transferPinHash, input.pin);
  if (!pinMatches) {
    throw forbidden("That 6-digit transfer PIN is incorrect.");
  }

  const clientRequestId = input.clientRequestId?.trim() || null;

  if (clientRequestId) {
    const existingTransfer = await prisma.walletTransfer.findFirst({
      where: {
        senderId: input.senderId,
        clientRequestId,
      },
      include: {
        senderWallet: true,
        recipientWallet: true,
      },
    });

    if (existingTransfer) {
      return {
        wallet: buildWalletSummary(existingTransfer.senderWallet),
        transfer: {
          id: existingTransfer.id,
          reference: existingTransfer.reference,
          amountNotsip: existingTransfer.amountNotsip.toFixed(2),
          senderId: existingTransfer.senderId,
          recipientId: existingTransfer.recipientId,
          createdAt: existingTransfer.createdAt,
        },
        recipient: recipientMember.user,
        recipientWallet: buildWalletSummary(existingTransfer.recipientWallet),
        idempotentReplay: true,
      };
    }
  }

  const feeAmount = amount.mul(PLATFORM_FEE_BPS).div(10_000).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const totalDebit = amount.add(feeAmount);

  if (senderWallet.balanceNotsip.lt(totalDebit)) {
    throw badRequest(`You do not have enough NotsipBooks. Amount: ${amount.toFixed(2)}, Fee: ${feeAmount.toFixed(2)}, Total: ${totalDebit.toFixed(2)}`);
  }

  const reference = `NBX-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;

  const result = await prisma.$transaction(async (tx) => {
    if (clientRequestId) {
      const duplicate = await tx.walletTransfer.findFirst({
        where: {
          senderId: input.senderId,
          clientRequestId,
        },
        include: {
          senderWallet: true,
          recipientWallet: true,
        },
      });

      if (duplicate) {
        return {
          outboxId: null as string | null,
          transfer: duplicate,
          senderWallet: duplicate.senderWallet,
          recipientWallet: duplicate.recipientWallet,
        };
      }
    }

    const debit = await tx.walletAccount.updateMany({
      where: {
        id: senderWallet.id,
        balanceNotsip: {
          gte: totalDebit,
        },
      },
      data: {
        balanceNotsip: {
          decrement: totalDebit,
        },
      },
    });

    if (debit.count !== 1) {
      throw badRequest("You do not have enough NotsipBooks for that transfer.");
    }

    const nextSenderWallet = await tx.walletAccount.findUniqueOrThrow({
      where: { id: senderWallet.id },
    });

    const nextRecipientWallet = await tx.walletAccount.update({
      where: { id: recipientWallet.id },
      data: {
        balanceNotsip: {
          increment: amount,
        },
      },
    });
    
    // Platform Fee Collection
    let nextTreasuryWallet = null;
    if ((env as any).PLATFORM_TREASURY_USER_ID) {
      nextTreasuryWallet = await tx.walletAccount.upsert({
        where: { userId: (env as any).PLATFORM_TREASURY_USER_ID },
        update: { balanceNotsip: { increment: feeAmount } },
        create: { userId: (env as any).PLATFORM_TREASURY_USER_ID, balanceNotsip: feeAmount },
      });
    }

    const transfer = await tx.walletTransfer.create({
      data: {
        reference,
        senderWalletId: senderWallet.id,
        recipientWalletId: recipientWallet.id,
        senderId: input.senderId,
        recipientId: recipientMember.userId,
        chatId: input.chatId,
        clientRequestId,
        amountNotsip: amount,
      },
    });

    const ledgerEntries: any[] = [
      {
        walletAccountId: senderWallet.id,
        transferId: transfer.id,
        direction: "DEBIT",
        entryType: "CHAT_TRANSFER",
        amountNotsip: totalDebit,
        balanceAfter: nextSenderWallet.balanceNotsip,
        metadata: { reference, chatId: input.chatId, counterpartyUserId: recipientMember.userId, fee: feeAmount.toFixed(2) },
      },
      {
        walletAccountId: recipientWallet.id,
        transferId: transfer.id,
        direction: "CREDIT",
        entryType: "CHAT_TRANSFER",
        amountNotsip: amount,
        balanceAfter: nextRecipientWallet.balanceNotsip,
        metadata: { reference, chatId: input.chatId, counterpartyUserId: input.senderId },
      },
    ];

    if (nextTreasuryWallet) {
      ledgerEntries.push({
        walletAccountId: nextTreasuryWallet.id,
        transferId: transfer.id,
        direction: "CREDIT",
        entryType: "PLATFORM_FEE",
        amountNotsip: feeAmount,
        balanceAfter: nextTreasuryWallet.balanceNotsip,
        metadata: { reference },
      });
    }

    await tx.walletLedgerEntry.createMany({ data: ledgerEntries as any });

    const outbox = await tx.appOutboxEvent.create({
      data: {
        eventType: "wallet.transfer.completed",
        aggregateType: "wallet_transfer",
        aggregateId: transfer.id,
        payload: {
          transferId: transfer.id,
          chatId: input.chatId,
          senderId: input.senderId,
          recipientId: recipientMember.userId,
          reference,
        },
      },
    });

    await writeAuditLog(tx, {
      actorId: input.senderId,
      targetUserId: recipientMember.userId,
      action: "wallet.transfer.completed",
      entityType: "wallet_transfer",
      entityId: transfer.id,
      metadata: {
        reference,
        chatId: input.chatId,
        amountNotsip: amount.toFixed(2),
      },
    });

    return {
      outboxId: outbox.id,
      transfer,
      senderWallet: nextSenderWallet,
      recipientWallet: nextRecipientWallet,
    };
  });

  if (result.outboxId) {
    const queued = await enqueueWalletOutboxJob(result.outboxId);
    if (!queued) {
      await prisma.appOutboxEvent.updateMany({
        where: {
          id: result.outboxId,
          status: {
            in: ["PENDING", "FAILED"],
          },
        },
        data: {
          status: "PROCESSING",
          attempts: {
            increment: 1,
          },
          lastError: null,
        },
      });

      try {
        await materializeWalletTransferMessage(prisma, result.transfer.id, null);
        await prisma.appOutboxEvent.update({
          where: { id: result.outboxId },
          data: {
            status: "PROCESSED",
            processedAt: new Date(),
            lastError: null,
          },
        });
      } catch (error) {
        await prisma.appOutboxEvent.update({
          where: { id: result.outboxId },
          data: {
            status: "FAILED",
            lastError: error instanceof Error ? error.message : "Inline wallet materialization failed",
          },
        });
        throw error;
      }
    }
  }

  return {
    wallet: buildWalletSummary(result.senderWallet),
    transfer: {
      id: result.transfer.id,
      reference: result.transfer.reference,
      amountNotsip: result.transfer.amountNotsip.toFixed(2),
      senderId: result.transfer.senderId,
      recipientId: result.transfer.recipientId,
      createdAt: result.transfer.createdAt,
    },
    recipient: recipientMember.user,
    recipientWallet: buildWalletSummary(result.recipientWallet),
  };
}

export async function creditExternalDeposit(
  prisma: PrismaClient,
  input: {
    userId: string;
    amountNotsip: unknown;
    reference: string;
    provider: string;
    metadata?: Record<string, unknown>;
  },
) {
  const amount = parseTransferAmount(input.amountNotsip);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.walletOperation.findFirst({
      where: {
        initiatedById: input.userId,
        clientRequestId: input.reference,
      },
    });

    if (existing) {
      const wallet = await ensureWalletAccount(tx, input.userId);
      return {
        credited: false,
        alreadyProcessed: true,
        operationId: existing.id,
        wallet: buildWalletSummary(wallet),
      };
    }

    const wallet = await ensureWalletAccount(tx, input.userId);
    const nextWallet = await tx.walletAccount.update({
      where: { id: wallet.id },
      data: {
        balanceNotsip: {
          increment: amount,
        },
      },
    });

    const operation = await tx.walletOperation.create({
      data: {
        reference: `MOMO-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`,
        type: "CASH_IN",
        status: "COMPLETED",
        customerId: input.userId,
        customerWalletId: wallet.id,
        initiatedById: input.userId,
        clientRequestId: input.reference,
        amountNotsip: amount,
        cashAmountRwf: amount,
        externalReference: input.reference,
        note: "Mobile money deposit",
        metadata: {
          provider: input.provider,
          ...(input.metadata ?? {}),
        },
      },
    });

    await tx.walletLedgerEntry.create({
      data: {
        walletAccountId: wallet.id,
        operationId: operation.id,
        direction: "CREDIT",
        entryType: "EXTERNAL_DEPOSIT",
        amountNotsip: amount,
        balanceAfter: nextWallet.balanceNotsip,
        metadata: {
          reference: input.reference,
          provider: input.provider,
        },
      },
    });

    await writeAuditLog(tx, {
      actorId: input.userId,
      targetUserId: input.userId,
      action: "wallet.deposit.completed",
      entityType: "wallet_operation",
      entityId: operation.id,
      metadata: {
        reference: input.reference,
        provider: input.provider,
        amountNotsip: amount.toFixed(2),
      },
    });

    return {
      credited: true,
      alreadyProcessed: false,
      operationId: operation.id,
      wallet: buildWalletSummary(nextWallet),
    };
  });
}
