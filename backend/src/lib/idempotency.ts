import { Prisma } from "@prisma/client";

export function isUniqueConstraintError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2002";
  }

  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === "P2002",
  );
}

export async function runIdempotentCreate<T>(input: {
  create: () => Promise<T>;
  findExisting: () => Promise<T | null>;
}) {
  try {
    return {
      value: await input.create(),
      created: true,
    };
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }

    const existing = await input.findExisting();
    if (!existing) {
      throw error;
    }

    return {
      value: existing,
      created: false,
    };
  }
}
