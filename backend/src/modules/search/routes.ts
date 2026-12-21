import type { FastifyPluginAsync } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getAcceptedFriendIds } from "../../lib/social";
import { getLivePresenceByUserIds, serializeViewerFacingUser, viewerFacingUserSelect } from "../../lib/users";
import { buildAccessibleContentWhere, buildUnblockedAuthorWhere, buildVisibleMessageSearchClauses } from "../../lib/visibility";

const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";

const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(120),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
  friendsOnly: z.enum(["true", "false"]).optional(),
  /** Restrict to people with at least one currently approved credential. */
  verifiedOnly: z.enum(["true", "false"]).optional(),
  /** Restrict to a profession category, e.g. HEALTH, LAW, ENGINEERING. */
  category: z
    .enum([
      "HEALTH",
      "LAW",
      "ENGINEERING",
      "EDUCATION",
      "FINANCE",
      "TRADES",
      "BUSINESS",
      "AGRICULTURE",
      "PUBLIC_SERVICE",
      "STUDENT",
      "OTHER",
    ])
    .optional(),
  /** Restrict to people whose confirmed position is in this country. */
  country: z.string().length(2).optional(),
});

const searchRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/search/users",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = searchQuerySchema.parse(request.query);
      const viewerId = request.authUser!.sub;
      const limit = query.limit;
      const page = query.page;
      const offset = (page - 1) * limit;
      const friendIds = await getAcceptedFriendIds(fastify.prisma, viewerId);
      const friendIdSet = new Set(friendIds);
      if (query.friendsOnly === "true" && friendIds.length === 0) {
        return {
          items: [],
          meta: { page, limit },
        };
      }

      const rankedUserIds = await fastify.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT u.id
        FROM users u
        LEFT JOIN trust_scores t ON t.user_id = u.id
        WHERE to_tsvector('simple', coalesce(u.username, '') || ' ' || coalesce(u.email, '') || ' ' || coalesce(u.bio, ''))
          @@ websearch_to_tsquery('simple', ${query.q})
          AND NOT EXISTS (
            SELECT 1
            FROM blocked_users b
            WHERE (
              b.blocker_id = ${viewerId}
              AND b.blocked_id = u.id
            ) OR (
              b.blocker_id = u.id
              AND b.blocked_id = ${viewerId}
            )
          )
          ${query.friendsOnly === "true"
            ? Prisma.sql`AND u.id IN (${Prisma.join(friendIds)})`
            : Prisma.empty}
          ${query.verifiedOnly === "true"
            ? Prisma.sql`AND EXISTS (
                SELECT 1 FROM credentials c
                WHERE c.user_id = u.id
                  AND c.status = 'APPROVED'
                  AND (c.expires_at IS NULL OR c.expires_at > now())
              )`
            : Prisma.empty}
          ${query.category
            ? Prisma.sql`AND EXISTS (
                SELECT 1 FROM credentials c
                WHERE c.user_id = u.id
                  AND c.category = ${query.category}::"ProfessionCategory"
                  AND c.status = 'APPROVED'
                  AND (c.expires_at IS NULL OR c.expires_at > now())
              )`
            : Prisma.empty}
          ${query.country
            ? Prisma.sql`AND EXISTS (
                SELECT 1 FROM employments e
                WHERE e.user_id = u.id
                  AND e.status = 'ACTIVE'
                  AND e.country_code = ${query.country.toUpperCase()}
              )`
            : Prisma.empty}
        ORDER BY (
          ts_rank(
            to_tsvector('simple', coalesce(u.username, '') || ' ' || coalesce(u.email, '') || ' ' || coalesce(u.bio, '')),
            websearch_to_tsquery('simple', ${query.q})
          )
          + CASE WHEN u.verification_status = 'APPROVED' THEN 0.15 ELSE 0 END
          + CASE WHEN EXISTS (
              SELECT 1 FROM credentials c
              WHERE c.user_id = u.id
                AND c.status = 'APPROVED'
                AND (c.expires_at IS NULL OR c.expires_at > now())
            ) THEN 0.2 ELSE 0 END
          + coalesce(t.score, 0)::float / 1000.0
        ) DESC,
        u.username ASC,
        u.created_at DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `);

      const rankedUserIdOrder = rankedUserIds.map((row) => row.id);
      const rows =
        rankedUserIdOrder.length > 0
          ? await fastify.prisma.user.findMany({
              where: {
                id: {
                  in: rankedUserIdOrder,
                },
              },
              select: viewerFacingUserSelect,
            })
          : [];
      const rowsById = new Map(rows.map((row) => [row.id, row]));
      const livePresenceByUserId = await getLivePresenceByUserIds(rows.map((row) => row.id));

      return {
        items: rankedUserIdOrder
          .map((id) => rowsById.get(id))
          .filter((row): row is (typeof rows)[number] => Boolean(row))
          .map((row) =>
            serializeViewerFacingUser(row, {
              isFriend: friendIdSet.has(row.id),
              isOnline: livePresenceByUserId.get(row.id),
            }),
          ),
        meta: { page, limit },
      };
    },
  );

  fastify.get(
    "/search/communities",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = searchQuerySchema.parse(request.query);
      const limit = query.limit;
      const page = query.page;
      const offset = (page - 1) * limit;

      const rows = await fastify.prisma.$queryRaw<
        Array<{
          id: string;
          name: string;
          description: string | null;
          coverImage: string | null;
          createdAt: Date;
          joined: boolean;
          memberCount: number;
        }>
      >(Prisma.sql`
        SELECT
          c.id,
          c.name,
          c.description,
          c.cover_image AS "coverImage",
          c.created_at AS "createdAt",
          EXISTS (
            SELECT 1
            FROM community_members viewer_membership
            WHERE viewer_membership.community_id = c.id
              AND viewer_membership.user_id = ${request.authUser!.sub}
          ) AS joined,
          COALESCE(member_counts.member_count, 0)::int AS "memberCount"
        FROM communities c
        LEFT JOIN (
          SELECT cg.community_id, COUNT(DISTINCT cm.user_id) AS member_count
          FROM community_groups cg
          JOIN chats ch ON ch.community_group_id = cg.id
          JOIN chat_members cm ON cm.chat_id = ch.id
          GROUP BY cg.community_id
        ) AS member_counts ON member_counts.community_id = c.id
        WHERE to_tsvector('simple', coalesce(c.name, '') || ' ' || coalesce(c.description, ''))
          @@ websearch_to_tsquery('simple', ${query.q})
        ORDER BY ts_rank(
          to_tsvector('simple', coalesce(c.name, '') || ' ' || coalesce(c.description, '')),
          websearch_to_tsquery('simple', ${query.q})
        ) DESC,
        c.created_at DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `);

      return { items: rows, meta: { page, limit } };
    },
  );

  fastify.get(
    "/search/posts",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = searchQuerySchema.parse(request.query);
      const viewerId = request.authUser!.sub;
      const limit = query.limit;
      const page = query.page;
      const offset = (page - 1) * limit;
      const [friendIds, followingRows] = await Promise.all([
        getAcceptedFriendIds(fastify.prisma, viewerId),
        fastify.prisma.follow.findMany({
          where: {
            followerId: viewerId,
          },
          select: {
            followingId: true,
          },
        }),
      ]);
      const followingIds = followingRows.map((row) => row.followingId);

      const rankedPostIds = await fastify.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT p.id
        FROM posts p
        WHERE p.is_archived = false
          AND to_tsvector('simple', coalesce(p.caption, ''))
            @@ websearch_to_tsquery('simple', ${query.q})
          AND NOT EXISTS (
            SELECT 1
            FROM blocked_users b
            WHERE (
              b.blocker_id = ${viewerId}
              AND b.blocked_id = p.user_id
            ) OR (
              b.blocker_id = p.user_id
              AND b.blocked_id = ${viewerId}
            )
          )
          AND (
            p.user_id = ${viewerId}
            OR (${friendIds.length > 0 ? Prisma.sql`p.user_id IN (${Prisma.join(friendIds)})` : Prisma.sql`false`} AND p.visibility IN ('PUBLIC', 'FRIENDS_ONLY'))
            OR (${followingIds.length > 0 ? Prisma.sql`p.user_id IN (${Prisma.join(followingIds)})` : Prisma.sql`false`} AND p.visibility = 'PUBLIC')
            OR p.visibility = 'PUBLIC'
          )
        ORDER BY ts_rank(
          to_tsvector('simple', coalesce(p.caption, '')),
          websearch_to_tsquery('simple', ${query.q})
        ) DESC,
        p.created_at DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `);

      const rankedPostIdOrder = rankedPostIds.map((row) => row.id);
      const rows =
        rankedPostIdOrder.length > 0
          ? await fastify.prisma.post.findMany({
              where: {
                id: {
                  in: rankedPostIdOrder,
                },
                ...buildUnblockedAuthorWhere({ viewerId }),
                ...buildAccessibleContentWhere({
                  viewerId,
                  friendIds,
                  followingIds,
                }),
              },
              select: {
                id: true,
                caption: true,
                mediaUrl: true,
                mediaType: true,
                createdAt: true,
                user: {
                  select: {
                    id: true,
                    username: true,
                    profilePictureUrl: true,
                  },
                },
              },
            })
          : [];
      const rowsById = new Map(rows.map((row) => [row.id, row]));

      return {
        items: rankedPostIdOrder
          .map((id) => rowsById.get(id))
          .filter((row): row is (typeof rows)[number] => Boolean(row))
          .map((row) => ({
          id: row.id,
          caption: row.caption,
          mediaUrl: row.mediaUrl,
          mediaType: row.mediaType,
          createdAt: row.createdAt,
          userId: row.user.id,
          username: row.user.username,
          profilePictureUrl: row.user.profilePictureUrl,
        })),
        meta: { page, limit },
      };
    },
  );

  fastify.get(
    "/search/messages",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = searchQuerySchema.parse(request.query);
      const viewerId = request.authUser!.sub;
      const limit = query.limit;
      const page = query.page;
      const offset = (page - 1) * limit;
      const memberships = await fastify.prisma.chatMember.findMany({
        where: {
          userId: viewerId,
        },
        select: {
          chatId: true,
          clearedAt: true,
          deletedAt: true,
        },
      });

      if (memberships.length === 0) {
        return {
          items: [],
          meta: { page, limit },
        };
      }

      const visibilityClauses = buildVisibleMessageSearchClauses(memberships);
      const rows = await fastify.prisma.$queryRaw<
        Array<{
          id: string;
          chatId: string;
          content: string | null;
          createdAt: Date;
          senderId: string;
          username: string;
        }>
      >(Prisma.sql`
        SELECT
          m.id,
          m.chat_id AS "chatId",
          m.content,
          m.created_at AS "createdAt",
          u.id AS "senderId",
          u.username
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        LEFT JOIN hidden_messages hm
          ON hm.message_id = m.id
         AND hm.user_id = ${viewerId}
        WHERE hm.message_id IS NULL
          AND m.is_deleted = false
          AND m.deleted_at IS NULL
          AND (m.expires_at IS NULL OR m.expires_at > NOW())
          AND (${Prisma.join(visibilityClauses, " OR ")})
          AND to_tsvector('simple', coalesce(m.content, ''))
            @@ websearch_to_tsquery('simple', ${query.q})
        ORDER BY ts_rank(
          to_tsvector('simple', coalesce(m.content, '')),
          websearch_to_tsquery('simple', ${query.q})
        ) DESC,
        m.created_at DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `);

      return { items: rows, meta: { page, limit } };
    },
  );
};

export default searchRoutes;
