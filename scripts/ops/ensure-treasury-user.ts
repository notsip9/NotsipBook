/**
 * Creates the platform treasury user that receives the 0.1% wallet transfer fee.
 *
 * The account is not meant to be used interactively: a random password is generated
 * and never printed or stored. Run once per environment, then set the printed id as
 * PLATFORM_TREASURY_USER_ID on the API/wallet runtime.
 *
 * Usage:
 *   npx tsx scripts/ops/ensure-treasury-user.ts
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../../backend/src/lib/security";

const TREASURY_USERNAME = "notsipbook.treasury";
const TREASURY_EMAIL = `${TREASURY_USERNAME}@notsip.book`;

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.user.findUnique({
    where: { username: TREASURY_USERNAME },
    select: { id: true, username: true, email: true },
  });

  if (existing) {
    console.log(JSON.stringify({ created: false, ...existing }));
    return;
  }

  const passwordHash = await hashPassword(`${randomBytes(48).toString("base64url")}Aa1!`);
  const user = await prisma.user.create({
    data: {
      username: TREASURY_USERNAME,
      email: TREASURY_EMAIL,
      passwordHash,
      role: "USER",
      status: "ACTIVE",
      bio: "System account. Receives the 0.1% platform fee on NotsipBook transfers.",
      notificationPreferences: { system: true },
      privacySettings: { hideFromSearch: true },
    },
    select: { id: true, username: true, email: true },
  });

  console.log(JSON.stringify({ created: true, ...user }));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
