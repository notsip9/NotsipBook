import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import { hashPassword } from "../backend/src/lib/security";
import { defaultNotificationPreferences, defaultPrivacySettings } from "../backend/src/lib/users";

const prisma = new PrismaClient();

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function main() {
  if (required("CONFIRM_FOUNDER_ADMIN_PROVISIONING") !== "YES") {
    throw new Error("Refusing to run: set CONFIRM_FOUNDER_ADMIN_PROVISIONING=YES for this one-time operator action.");
  }

  const email = required("FOUNDER_ADMIN_EMAIL").toLowerCase();
  const username = required("FOUNDER_ADMIN_USERNAME").toLowerCase();
  const password = required("FOUNDER_ADMIN_PASSWORD");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("FOUNDER_ADMIN_EMAIL must be a valid email address.");
  if (!/^[a-z0-9_]{3,32}$/.test(username)) throw new Error("FOUNDER_ADMIN_USERNAME must be 3-32 lowercase letters, digits, or underscores.");
  if (password.length < 14 || password.length > 128) throw new Error("FOUNDER_ADMIN_PASSWORD must be 14-128 characters.");
  if (password.includes("\n") || password.includes("\r")) throw new Error("FOUNDER_ADMIN_PASSWORD must not contain newline characters.");

  const passwordHash = await hashPassword(password);
  const result = await prisma.$transaction(async (tx) => {
    const byEmail = await tx.user.findUnique({ where: { email }, select: { id: true, username: true, role: true } });
    const byUsername = await tx.user.findUnique({ where: { username }, select: { id: true, email: true } });

    if (byUsername && byUsername.email !== email) {
      throw new Error("The requested username already belongs to a different account; no changes were made.");
    }

    let userId: string;
    let action: "created" | "promoted";
    if (byEmail) {
      userId = byEmail.id;
      action = "promoted";
      await tx.user.update({
        where: { id: byEmail.id },
        data: { role: UserRole.SUPER_ADMIN, status: UserStatus.ACTIVE, passwordHash },
      });
      await tx.refreshSession.updateMany({
        where: { userId: byEmail.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      const user = await tx.user.create({
        data: {
          username,
          email,
          passwordHash,
          role: UserRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
          privacySettings: defaultPrivacySettings,
          notificationPreferences: defaultNotificationPreferences,
          walletAccount: { create: {} },
        },
        select: { id: true },
      });
      userId = user.id;
      action = "created";
    }

    await tx.auditLog.create({
      data: {
        targetUserId: userId,
        action: action === "created" ? "FOUNDER_SUPER_ADMIN_CREATED" : "FOUNDER_SUPER_ADMIN_PROMOTED_AND_CREDENTIALS_ROTATED",
        entityType: "User",
        entityId: userId,
        metadata: { provisioningMethod: "one-time-operator-script", role: "SUPER_ADMIN", sessionsRevoked: action === "promoted" },
      },
    });

    return { userId, action };
  });

  // Never print credentials or password hashes. The operator already supplied the secret.
  console.log(`Founder admin ${result.action}. User ID: ${result.userId}. Role: SUPER_ADMIN. Active sessions revoked if an account already existed.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Founder admin provisioning failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
