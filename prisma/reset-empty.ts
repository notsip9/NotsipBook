import { PrismaClient } from "@prisma/client";
import { clearDatabase } from "./clear-database";

const prisma = new PrismaClient();

async function main() {
  await clearDatabase(prisma);
  console.log("Database cleared. No demo or test data remains.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
