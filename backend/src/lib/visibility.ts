import { Prisma, PrivacyLevel } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { forbidden } from "./errors";
import { areFriends, hasBlockBetween } from "./social";

function toAuthorClause(authorField: string, value: string | string[]) {
  return Array.isArray(value)
    ? ({ [authorField]: { in: value } } as Record<string, unknown>)
    : ({ [authorField]: value } as Record<string, unknown>);
}

export function buildAccessibleContentWhere(input: {
  viewerId: string;
  friendIds: string[];
  followingIds?: string[];
  authorField?: string;
  includePublicAudience?: boolean;
}) {
  const authorField = input.authorField ?? "userId";
  const friendIdSet = new Set(input.friendIds);
  const publicAudienceIds = (input.followingIds ?? []).filter((userId) => userId !== input.viewerId && !friendIdSet.has(userId));
  const clauses: Array<Record<string, unknown>> = [toAuthorClause(authorField, input.viewerId)];

  if (input.friendIds.length > 0) {
    clauses.push({
      ...toAuthorClause(authorField, input.friendIds),
      visibility: {
        in: [PrivacyLevel.PUBLIC, PrivacyLevel.FRIENDS_ONLY],
      },
    });
  }

  if (publicAudienceIds.length > 0) {
    clauses.push({
      ...toAuthorClause(authorField, publicAudienceIds),
      visibility: PrivacyLevel.PUBLIC,
    });
  }

  if (input.includePublicAudience ?? true) {
    clauses.push({
      visibility: PrivacyLevel.PUBLIC,
    });
  }

  return {
    OR: clauses,
  };
}

export function buildUnblockedAuthorWhere(input: {
  viewerId: string;
  authorRelation?: string;
}) {
  const authorRelation = input.authorRelation ?? "user";

  return {
    [authorRelation]: {
      blocksIssued: {
        none: {
          blockedId: input.viewerId,
        },
      },
      blocksReceived: {
        none: {
          blockerId: input.viewerId,
        },
      },
    },
  };
}

export async function assertCanViewContent(
  prisma: PrismaClient,
  input: {
    viewerId: string;
    ownerId: string;
    visibility: PrivacyLevel;
    entityLabel?: string;
  },
) {
  if (input.viewerId === input.ownerId) {
    return;
  }

  if (await hasBlockBetween(prisma, input.viewerId, input.ownerId)) {
    throw forbidden(`${input.entityLabel ?? "Content"} is unavailable.`);
  }

  if (input.visibility === PrivacyLevel.PUBLIC) {
    return;
  }

  if (input.visibility === PrivacyLevel.FRIENDS_ONLY && (await areFriends(prisma, input.viewerId, input.ownerId))) {
    return;
  }

  throw forbidden(`${input.entityLabel ?? "Content"} is unavailable.`);
}

export function buildVisibleMessageSearchClauses(memberships: Array<{
  chatId: string;
  clearedAt: Date | null;
  deletedAt: Date | null;
}>) {
  return memberships.map((membership) => {
    const visibilityCutoff =
      membership.clearedAt && membership.deletedAt
        ? membership.clearedAt > membership.deletedAt
          ? membership.clearedAt
          : membership.deletedAt
        : membership.clearedAt ?? membership.deletedAt;

    return visibilityCutoff
      ? Prisma.sql`(m.chat_id = ${membership.chatId} AND m.created_at > ${visibilityCutoff})`
      : Prisma.sql`(m.chat_id = ${membership.chatId})`;
  });
}
