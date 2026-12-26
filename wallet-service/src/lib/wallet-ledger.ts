import { Prisma, type PrismaClient } from "@prisma/client";
import { badRequest, forbidden, notFound } from "../../../backend/src/lib/errors";
import { enqueueWalletOutboxJob } from "../../../backend/src/lib/queues";
import { hashPassword, verifyPassword } from "../../../backend/src/lib/security";
import { hasBlockBetween } from "../../../backend/src/lib/social";
import { materializeWalletTransferMessage } from "../../../backend/src/lib/wallet-materializer";
import { formatNb } from "./nb-monetary";
import { normalizeWalletAddress } from "./wallet-contacts";
import {
  creditPurchasedCash,
  notsipToMinor,
  transferInternal,
  walletBuckets,
  type WalletBuckets,
} from "./nb-treasury";

const ZERO_DECIMAL = new Prisma.Decimal("0.00");
const MIN_TRANSFER_AMOUNT = new Prisma.Decimal("0.01");
const MAX_TRANSFER_AMOUNT = new Prisma.Decimal("9999999999999999.99");
const TRANSFER_PIN_PATTERN = /^\d{6}$/;

type PrismaLike = PrismaClient | Prisma.TransactionClient;

function buildWalletSummary(
  wallet: {
    id: string;
    balanceNotsip: Prisma.Decimal;
    transferPinHash: string | null;
    transferPinSetAt: Date | null;
  },
  buckets?: WalletBuckets,
) {
  const balance = buckets ? new Prisma.Decimal(buckets.total.toString()).div(100) : wallet.balanceNotsip;
  return {
    id: wallet.id,
    balanceNotsip: balance.toFixed(2),
    balanceNotsipText: balance.toFixed(2),
    earnedNotsip: buckets ? formatNb(buckets.earned) : undefined,
    purchasedNotsip: buckets ? formatNb(buckets.purchased) : undefined,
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
      balanceNotsip: ZERO_DECIMAL,
    },
  });
}

export async function getWalletSummary(prisma: PrismaClient, userId: string) {
  const wallet = await ensureWalletAccount(prisma, userId);
  const buckets = await walletBuckets(prisma, userId);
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
    wallet: buildWalletSummary(wallet, buckets),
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
  const buckets = await walletBuckets(prisma, input.userId);

  return {
    wallet: buildWalletSummary(updatedWallet, buckets),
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

/**
 * Chat transfer. Money moves through the unified NB ledger
 * (`transferInternal`, bucket-preserving) with the published transfer fee
 * charged to the sender on top of the amount. The recipient receives 100%.
 */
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
  const amountMinor = notsipToMinor(amount);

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

  if (!senderWallet.transferPinHash) {
    throw badRequest("Create your 6-digit transfer PIN before sending NotsipBooks.");
  }

  const pinMatches = await verifyPassword(senderWallet.transferPinHash, input.pin);
  if (!pinMatches) {
    throw forbidden("That 6-digit transfer PIN is incorrect.");
  }

  const clientRequestId = input.clientRequestId?.trim() || null;

  const result = await transferInternal(prisma, {
    senderId: input.senderId,
    recipientId: recipientMember.userId,
    amountMinor,
    kind: "CHAT",
    chatId: input.chatId,
    clientRequestId,
    metadata: { chatId: input.chatId },
  });

  if (result.duplicate) {
    return {
      wallet: buildWalletSummary(result.senderWallet),
      transfer: {
        id: result.transfer.id,
        reference: result.transfer.reference,
        amountNotsip: result.transfer.amountNotsip.toFixed(2),
        feeNotsip: formatNb(result.feeMinor),
        totalDebitNotsip: formatNb(notsipToMinor(result.transfer.amountNotsip) + result.feeMinor),
        senderId: result.transfer.senderId,
        recipientId: result.transfer.recipientId,
        createdAt: result.transfer.createdAt,
      },
      recipient: recipientMember.user,
      recipientWallet: buildWalletSummary(result.recipientWallet),
      idempotentReplay: true,
    };
  }

  const outbox = await prisma.appOutboxEvent.create({
    data: {
      eventType: "wallet.transfer.completed",
      aggregateType: "wallet_transfer",
      aggregateId: result.transfer.id,
      payload: {
        transferId: result.transfer.id,
        chatId: input.chatId,
        senderId: input.senderId,
        recipientId: recipientMember.userId,
        reference: result.transfer.reference,
      },
    },
  });

  const queued = await enqueueWalletOutboxJob(outbox.id);
  if (!queued) {
    await prisma.appOutboxEvent.updateMany({
      where: {
        id: outbox.id,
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
        where: { id: outbox.id },
        data: {
          status: "PROCESSED",
          processedAt: new Date(),
          lastError: null,
        },
      });
    } catch (error) {
      await prisma.appOutboxEvent.update({
        where: { id: outbox.id },
        data: {
          status: "FAILED",
          lastError: error instanceof Error ? error.message : "Inline wallet materialization failed",
        },
      });
      throw error;
    }
  }

  return {
    wallet: buildWalletSummary(result.senderWallet),
    transfer: {
      id: result.transfer.id,
      reference: result.transfer.reference,
      amountNotsip: result.transfer.amountNotsip.toFixed(2),
      feeNotsip: formatNb(result.feeMinor),
      totalDebitNotsip: formatNb(notsipToMinor(result.transfer.amountNotsip) + result.feeMinor),
      senderId: result.transfer.senderId,
      recipientId: result.transfer.recipientId,
      createdAt: result.transfer.createdAt,
    },
    recipient: recipientMember.user,
    recipientWallet: buildWalletSummary(result.recipientWallet),
  };
}

/**
 * Mobile-money / cash-in credit path. Records the deposit as a purchased NB
 * issuance against treasury float, never as a free balance credit.
 */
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
  const result = await creditPurchasedCash(prisma, {
    userId: input.userId,
    amountMinor: notsipToMinor(amount),
    reference: input.reference,
    provider: input.provider,
    metadata: input.metadata,
  });

  const wallet = await ensureWalletAccount(prisma, input.userId);
  const buckets = await walletBuckets(prisma, input.userId);

  return {
    credited: result.credited,
    alreadyProcessed: result.alreadyProcessed,
    operationId: result.operationId,
    wallet: buildWalletSummary(wallet, buckets),
  };
}

/**
 * Peer-to-peer send by username or `user@notsip.book` handle. Money moves
 * through the unified NB ledger (`transferInternal`, bucket-preserving) with
 * the published fixed fee charged to the sender on top; protected by the
 * sender's 6-digit wallet PIN and existing block graph.
 */
export async function sendP2PTransfer(
  prisma: PrismaClient,
  input: {
    senderId: string;
    recipient: string;
    amount: unknown;
    pin: string;
    note?: string | null;
    clientRequestId?: string | null;
  },
) {
  assertTransferPinFormat(input.pin);
  const amount = parseTransferAmount(input.amount);
  const amountMinor = notsipToMinor(amount);
  const recipientUsername = normalizeWalletAddress(input.recipient);

  const [sender, recipient] = await Promise.all([
    prisma.user.findUnique({
      where: { id: input.senderId },
      select: { id: true, username: true, status: true },
    }),
    prisma.user.findUnique({
      where: { username: recipientUsername },
      select: { id: true, username: true, profilePictureUrl: true, status: true },
    }),
  ]);

  if (!sender || sender.status !== "ACTIVE") {
    throw forbidden("Your account cannot send NotsipBooks right now.");
  }
  if (!recipient || recipient.status !== "ACTIVE") {
    throw notFound("No active NotsipBook account matches that handle.");
  }
  if (recipient.id === input.senderId) {
    throw badRequest("You cannot send NotsipBooks to yourself.");
  }
  if (await hasBlockBetween(prisma, input.senderId, recipient.id)) {
    throw forbidden("You cannot send NotsipBooks to this account.");
  }

  const senderWallet = await ensureWalletAccount(prisma, input.senderId);
  if (!senderWallet.transferPinHash) {
    throw badRequest("Create your 6-digit transfer PIN before sending NotsipBooks.");
  }
  const pinMatches = await verifyPassword(senderWallet.transferPinHash, input.pin);
  if (!pinMatches) {
    throw forbidden("That 6-digit transfer PIN is incorrect.");
  }

  const note = input.note?.trim().slice(0, 280) || null;
  const result = await transferInternal(prisma, {
    senderId: input.senderId,
    recipientId: recipient.id,
    amountMinor,
    kind: "P2P",
    note,
    clientRequestId: input.clientRequestId?.trim() || null,
    metadata: { recipientHandle: normalizeWalletAddress(recipient.username) },
  });

  if (!result.duplicate) {
    await prisma.notification
      .create({
        data: {
          userId: recipient.id,
          actorId: input.senderId,
          type: "SYSTEM",
          data: {
            title: `You received ${formatNb(amountMinor)} NB`,
            message: `From @${sender.username}`,
            details: `FT Id: ${result.transfer.reference} · Fee: ${formatNb(result.feeMinor)} NB (paid by sender) · Code: NB-EN`,
            transferReference: result.transfer.reference,
            feeNotsip: formatNb(result.feeMinor),
            templateCode: "NB-EN",
          },
        },
      })
      .catch(() => undefined);
  }

  const [senderBuckets, recipientBuckets] = await Promise.all([
    walletBuckets(prisma, input.senderId),
    walletBuckets(prisma, recipient.id),
  ]);

  return {
    wallet: buildWalletSummary(result.senderWallet, senderBuckets),
    transfer: {
      id: result.transfer.id,
      reference: result.transfer.reference,
      amountNotsip: result.transfer.amountNotsip.toFixed(2),
      feeNotsip: formatNb(result.feeMinor),
      totalDebitNotsip: formatNb(notsipToMinor(result.transfer.amountNotsip) + result.feeMinor),
      senderId: result.transfer.senderId,
      recipientId: result.transfer.recipientId,
      note: result.transfer.note,
      createdAt: result.transfer.createdAt,
    },
    recipient: {
      id: recipient.id,
      username: recipient.username,
      profilePictureUrl: recipient.profilePictureUrl,
    },
    recipientWallet: buildWalletSummary(result.recipientWallet, recipientBuckets),
    idempotentReplay: result.duplicate,
  };
}
