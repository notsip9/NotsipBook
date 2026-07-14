import { PrismaClient } from "@prisma/client";
import Redis from "ioredis";

const REALTIME_EVENTS_CHANNEL = "notsipbook:realtime";

async function main() {
  const prisma = new PrismaClient();
  const redis = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:6380");

  try {
    const recipientEmail = process.argv[2] ?? "sarah@notsip.book";
    const recipient = await prisma.user.findUnique({ where: { email: recipientEmail } });
    if (!recipient) {
      console.error("Recipient not found:", recipientEmail);
      process.exit(1);
    }

    const chat = await prisma.chat.findFirst({
      where: { type: "PRIVATE", members: { some: { userId: recipient.id } } },
      include: { members: true },
    });

    if (!chat) {
      console.error("No private chat found for user", recipient.id);
      process.exit(1);
    }

    const other = chat.members.find((m) => m.userId !== recipient.id);
    const senderId = other?.userId ?? recipient.id;

    const message = {
      id: `debug-${Date.now()}`,
      chatId: chat.id,
      senderId,
      type: "TEXT",
      content: "Debug realtime message",
      metadata: {},
      createdAt: new Date().toISOString(),
    };

    const roomEvent = { room: `user:${recipient.id}`, event: "message_receive", payload: message };
    await redis.publish(REALTIME_EVENTS_CHANNEL, JSON.stringify(roomEvent));
    console.log("Published realtime event to", roomEvent.room);
  } finally {
    await prisma.$disconnect();
    await redis.quit();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
