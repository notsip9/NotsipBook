import type { FastifyPluginAsync } from "fastify";
import { ThemePreference } from "@prisma/client";
import { z } from "zod";
import { getLivePresenceByUserIds, selfUserSummarySelect } from "../../lib/users";

const settingsSchema = z.object({
  themePreference: z.nativeEnum(ThemePreference).optional(),
  privacySettings: z.record(z.string(), z.json()).optional(),
  notificationPreferences: z.record(z.string(), z.json()).optional(),
});

const settingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/settings/me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const user = await fastify.prisma.user.findUniqueOrThrow({
        where: { id: request.authUser!.sub },
        select: {
          id: true,
          themePreference: true,
          privacySettings: true,
          notificationPreferences: true,
        },
      });

      return { settings: user };
    },
  );

  fastify.patch(
    "/settings/me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = settingsSchema.parse(request.body);
      const user = await fastify.prisma.user.update({
        where: { id: request.authUser!.sub },
        data: body,
        select: selfUserSummarySelect,
      });
      const livePresenceByUserId = await getLivePresenceByUserIds([user.id]);

      return {
        user: {
          ...user,
          isOnline: livePresenceByUserId.get(user.id) ?? user.isOnline,
        },
      };
    },
  );
};

export default settingsRoutes;
