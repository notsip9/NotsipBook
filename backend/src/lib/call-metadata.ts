import { Prisma } from "@prisma/client";

const privilegedCallMetadataKeys = new Set([
  "timelineLogged",
  "timelineMessageId",
]);

export function sanitizeCallMetadata(metadata: Record<string, unknown> | undefined): Prisma.InputJsonObject {
  if (!metadata) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(metadata).filter(([key]) => !privilegedCallMetadataKeys.has(key)),
  ) as Prisma.InputJsonObject;
}
