import { PrismaClient } from "@prisma/client";

declare global {
  var __notsipPrisma__: PrismaClient | undefined;
}

export const prisma =
  globalThis.__notsipPrisma__ ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "warn", "error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__notsipPrisma__ = prisma;
}
