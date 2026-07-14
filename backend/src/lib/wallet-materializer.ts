import type { PrismaClient } from "@prisma/client";
import type { Server as SocketIOServer } from "socket.io";
import { Prisma } from "@prisma/client";
import { getMessagePayload, serializeMessage } from "./messages";
import { createNotification } from "./notifications";
import { publishRealtimeRoomEvent } from "./realtime-events";

async function emitRoomEvent(io: SocketIOServer | null | undefined, room: string, event: string, payload: unknown) {
  if (io) {
    io.to(room).emit(event, payload);
    return;
  }

  await publishRealtimeRoomEvent({ room, event, payload });
}

export async function materializeWalletTransferMessage(
  prisma: PrismaClient,
  transferId: string,
  io?: SocketIOServer | null,
) {
  const transfer = await prisma.walletTransfer.findUniqueOrThrow({
    where: { id: transferId },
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
  });

  if (!transfer.chatId) {
    return null;
  }

  let messageId = transfer.messageId;
  let createdMessageThisCall = false;

  if (!messageId) {
    const created = await prisma.$transaction(async (tx) => {
      const freshTransfer = await tx.walletTransfer.findUniqueOrThrow({
        where: { id: transferId },
        select: {
          id: true,
          messageId: true,
          chatId: true,
          senderId: true,
          reference: true,
          amountNotsip: true,
          recipientId: true,
          createdAt: true,
          sender: {
            select: {
              username: true,
            },
          },
          recipient: {
            select: {
              username: true,
            },
          },
        },
      });

      if (freshTransfer.messageId) {
        return freshTransfer.messageId;
      }

      const message = await tx.message.create({
        data: {
          chatId: freshTransfer.chatId!,
          senderId: freshTransfer.senderId,
          type: "TEXT",
          content: null,
          metadata: {
            displayType: "notsip_transfer",
            transferReference: freshTransfer.reference,
            amountNotsip: freshTransfer.amountNotsip.toFixed(2),
            senderId: freshTransfer.senderId,
            senderUsername: freshTransfer.sender.username,
            recipientId: freshTransfer.recipientId,
            recipientUsername: freshTransfer.recipient.username,
          } satisfies Prisma.InputJsonValue,
          reads: {
            create: {
              userId: freshTransfer.senderId,
            },
          },
        },
      });

      const linked = await tx.walletTransfer.updateMany({
        where: {
          id: transferId,
          messageId: null,
        },
        data: {
          messageId: message.id,
        },
      });

      if (linked.count === 0) {
        await tx.message.delete({
          where: {
            id: message.id,
          },
        });

        const existing = await tx.walletTransfer.findUniqueOrThrow({
          where: { id: transferId },
          select: {
            messageId: true,
          },
        });

        return existing.messageId;
      }

      await tx.chat.update({
        where: { id: freshTransfer.chatId! },
        data: {
          lastMessageAt: freshTransfer.createdAt,
        },
      });
      return message.id;
    });

    messageId = created ?? null;
    createdMessageThisCall = Boolean(created);
  }

  if (!messageId) {
    return null;
  }

  const [senderPayload, recipientPayload] = await Promise.all([
    getMessagePayload(prisma, messageId, transfer.senderId).then((message) => serializeMessage(message, transfer.senderId)),
    getMessagePayload(prisma, messageId, transfer.recipientId).then((message) => serializeMessage(message, transfer.recipientId)),
  ]);

  await Promise.all([
    emitRoomEvent(io, `user:${transfer.senderId}`, "message_send", senderPayload),
    emitRoomEvent(io, `user:${transfer.recipientId}`, "message_receive", recipientPayload),
  ]);

  if (createdMessageThisCall) {
    const recentSystemNotifications = await prisma.notification.findMany({
      where: {
        userId: transfer.recipientId,
        type: "SYSTEM",
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 10,
    });

    const alreadyNotified = recentSystemNotifications.some((notification) => {
      if (!notification.data || typeof notification.data !== "object" || Array.isArray(notification.data)) {
        return false;
      }

      return (notification.data as Record<string, unknown>).transferReference === transfer.reference;
    });

    if (!alreadyNotified) {
      await Promise.all([
        createNotification(
          {
            prisma,
            io: io ?? undefined,
          },
          {
            userId: transfer.recipientId,
            actorId: transfer.senderId,
            type: "SYSTEM",
            data: {
              title: `You have received ${transfer.amountNotsip.toFixed(2)} NBs`,
              message: `From @${transfer.sender.username}`,
              details: `FT Id: ${transfer.reference} · Fee: 0.00 NB · Code: NB-EN`,
              chatId: transfer.chatId,
              transferReference: transfer.reference,
              feeNotsip: "0.00",
              templateCode: "NB-EN",
            },
          },
        ),
        createNotification(
          {
            prisma,
            io: io ?? undefined,
          },
          {
            userId: transfer.senderId,
            actorId: transfer.recipientId,
            type: "SYSTEM",
            data: {
              title: `Your payment of ${transfer.amountNotsip.toFixed(2)} NBs was completed successfully`,
              message: `To @${transfer.recipient.username}`,
              details: `FT Id: ${transfer.reference} · Fee: 0.00 NB · Code: NB-EN`,
              chatId: transfer.chatId,
              transferReference: transfer.reference,
              feeNotsip: "0.00",
              templateCode: "NB-EN",
            },
          },
        ),
      ]);
    }
  }

  return {
    transfer,
    senderPayload,
    recipientPayload,
  };
}
