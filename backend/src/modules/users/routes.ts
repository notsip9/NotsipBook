import type { FastifyPluginAsync } from "fastify";
import { MediaPurpose, ThemePreference } from "@prisma/client";
import { z } from "zod";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { assertNotsipEmail, buildNotsipEmail, normalizeUsername } from "../../lib/domain";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { areFriends, hasBlockBetween } from "../../lib/social";
import {
  getLivePresenceByUserIds,
  getUserStats,
  selfUserSummarySelect,
  serializeViewerFacingUser,
  viewerFacingUserSelect,
} from "../../lib/users";
import { relativeOrAbsoluteUrlSchema } from "../../lib/url";
import { assertOwnedMediaReference } from "../../lib/media-reference";
import { buildUnblockedAuthorWhere } from "../../lib/visibility";

const updateProfileSchema = z.object({
  username: z.string().min(3).max(32).optional(),
  email: z.string().email().optional(),
  bio: z.string().max(280).nullable().optional(),
  profilePictureUrl: relativeOrAbsoluteUrlSchema.nullable().optional(),
  coverPhotoUrl: relativeOrAbsoluteUrlSchema.nullable().optional(),
  dateOfBirth: z.coerce.date().nullable().optional(),
  privacySettings: z.record(z.string(), z.json()).optional(),
  notificationPreferences: z.record(z.string(), z.json()).optional(),
  themePreference: z.nativeEnum(ThemePreference).optional(),
});

const usersRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/users/me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const user = await fastify.prisma.user.findUniqueOrThrow({
        where: { id: request.authUser!.sub },
        select: selfUserSummarySelect,
      });
      const livePresenceByUserId = await getLivePresenceByUserIds([user.id]);

      return {
        user: {
          ...user,
          isOnline: livePresenceByUserId.get(user.id) ?? user.isOnline,
        },
        stats: await getUserStats(fastify.prisma, user.id),
      };
    },
  );

  fastify.patch(
    "/users/me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = updateProfileSchema.parse(request.body);
      const userId = request.authUser!.sub;
      const nextUsername = body.username === undefined ? undefined : normalizeUsername(body.username);
      const nextEmail =
        body.email === undefined ? undefined : assertNotsipEmail(body.email);
      const resolvedUsername = nextUsername;
      const resolvedEmail =
        nextEmail ??
        (resolvedUsername !== undefined ? buildNotsipEmail(resolvedUsername) : undefined);

      if (resolvedUsername !== undefined && resolvedEmail !== buildNotsipEmail(resolvedUsername)) {
        throw badRequest("Email must match the username identity, for example user@notsip.book.");
      }

      if (resolvedUsername !== undefined || resolvedEmail !== undefined) {
        const identityConflict = await fastify.prisma.user.findFirst({
          where: {
            id: {
              not: userId,
            },
            OR: [
              resolvedUsername ? { username: resolvedUsername } : undefined,
              resolvedEmail ? { email: resolvedEmail } : undefined,
            ].filter(Boolean) as Array<{ username?: string; email?: string }>,
          },
          select: {
            id: true,
          },
        });

        if (identityConflict) {
          throw conflict("That username is already registered.");
        }
      }

      let profilePictureUrl = body.profilePictureUrl;
      if (body.profilePictureUrl) {
        const media = await assertOwnedMediaReference(fastify.prisma, {
          ownerId: userId,
          url: body.profilePictureUrl,
          label: "profile photo",
          allowedPurposes: [MediaPurpose.PROFILE],
          allowedMimePrefixes: ["image/"],
        });
        profilePictureUrl = media.publicUrl;
      }

      let coverPhotoUrl = body.coverPhotoUrl;
      if (body.coverPhotoUrl) {
        const media = await assertOwnedMediaReference(fastify.prisma, {
          ownerId: userId,
          url: body.coverPhotoUrl,
          label: "cover photo",
          allowedPurposes: [MediaPurpose.COVER],
          allowedMimePrefixes: ["image/"],
        });
        coverPhotoUrl = media.publicUrl;
      }

      const user = await fastify.prisma.user.update({
        where: { id: userId },
        data: {
          username: resolvedUsername,
          email: resolvedEmail,
          bio: body.bio === undefined ? undefined : body.bio,
          profilePictureUrl: body.profilePictureUrl === undefined ? undefined : profilePictureUrl,
          coverPhotoUrl: body.coverPhotoUrl === undefined ? undefined : coverPhotoUrl,
          dateOfBirth: body.dateOfBirth === undefined ? undefined : body.dateOfBirth,
          privacySettings: body.privacySettings,
          notificationPreferences: body.notificationPreferences,
          themePreference: body.themePreference,
        },
        select: selfUserSummarySelect,
      });
      const livePresenceByUserId = await getLivePresenceByUserIds([user.id]);

      return {
        user: {
          ...user,
          isOnline: livePresenceByUserId.get(user.id) ?? user.isOnline,
        },
        stats: await getUserStats(fastify.prisma, user.id),
      };
    },
  );

  fastify.get(
    "/users/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const viewerId = request.authUser!.sub;

      const user = await fastify.prisma.user.findUnique({
        where: { id: params.id },
        select: params.id === viewerId ? selfUserSummarySelect : viewerFacingUserSelect,
      });

      if (!user) {
        throw notFound("User not found.");
      }

      if (user.id === viewerId) {
        const livePresenceByUserId = await getLivePresenceByUserIds([user.id]);
        return {
          user: {
            ...user,
            isOnline: livePresenceByUserId.get(user.id) ?? user.isOnline,
          },
          stats: await getUserStats(fastify.prisma, user.id),
          relationship: {
            isSelf: true,
            isFriend: false,
            isFollowing: false,
            isFollowedBy: false,
            isBlocked: false,
            hasBlockedYou: false,
          },
        };
      }

      const [isFriend, isFollowing, isFollowedBy, blocked] = await Promise.all([
        areFriends(fastify.prisma, viewerId, user.id),
        fastify.prisma.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: viewerId,
              followingId: user.id,
            },
          },
        }),
        fastify.prisma.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: user.id,
              followingId: viewerId,
            },
          },
        }),
        hasBlockBetween(fastify.prisma, viewerId, user.id),
      ]);

      if (blocked) {
        throw badRequest("Profile is unavailable.");
      }
      const livePresenceByUserId = await getLivePresenceByUserIds([user.id]);

      return {
        user: serializeViewerFacingUser(user, {
          isFriend,
          isOnline: livePresenceByUserId.get(user.id),
        }),
        stats: await getUserStats(fastify.prisma, user.id),
        relationship: {
          isSelf: false,
          isFriend,
          isFollowing: Boolean(isFollowing),
          isFollowedBy: Boolean(isFollowedBy),
          isBlocked: false,
          hasBlockedYou: false,
        },
      };
    },
  );

  fastify.get(
    "/users/popular",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const viewerId = request.authUser!.sub;

      const [items, total] = await Promise.all([
        fastify.prisma.creatorRollup.findMany({
          where: buildUnblockedAuthorWhere({ viewerId }),
          include: {
            user: {
              select: viewerFacingUserSelect,
            },
          },
          orderBy: [{ score: "desc" }, { lastCalculatedAt: "desc" }],
          skip,
          take: limit,
        }),
        fastify.prisma.creatorRollup.count({
          where: buildUnblockedAuthorWhere({ viewerId }),
        }),
      ]);

      const livePresenceByUserId = await getLivePresenceByUserIds(items.map((entry) => entry.user.id));

      return {
        items: items.map((entry) => ({
          user: serializeViewerFacingUser(entry.user, {
            isOnline: livePresenceByUserId.get(entry.user.id),
          }),
          score: entry.score,
          followerCount: entry.followerCount,
          friendCount: entry.friendCount,
          postCount: entry.postCount,
          reelCount: entry.reelCount,
          updateCount: entry.updateCount,
          recentEngagements: entry.recentEngagements,
          lastCalculatedAt: entry.lastCalculatedAt,
        })),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );
};

export default usersRoutes;
