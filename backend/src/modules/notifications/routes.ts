import type { NotificationType } from "@prisma/client";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { notificationActorSelect } from "../../lib/users";

const IMPORTANT_NOTIFICATION_TYPES: NotificationType[] = ["FRIEND_REQUEST", "FRIEND_ACCEPTED", "FRIEND_REJECTED", "SYSTEM"];

const notificationsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/notifications",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const userId = request.authUser!.sub;
      const where = {
        userId,
        type: {
          in: IMPORTANT_NOTIFICATION_TYPES,
        },
      };

      const [items, total] = await Promise.all([
        fastify.prisma.notification.findMany({
          where,
          include: {
            actor: {
              select: notificationActorSelect,
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.notification.count({ where }),
      ]);

      return {
        items,
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.post(
    "/notifications/:id/read",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const notification = await fastify.prisma.notification.updateMany({
        where: {
          id: params.id,
          userId: request.authUser!.sub,
        },
        data: {
          isRead: true,
        },
      });

      return { success: notification.count > 0 };
    },
  );

  fastify.post(
    "/notifications/read-all",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      await fastify.prisma.notification.updateMany({
        where: {
          userId: request.authUser!.sub,
          isRead: false,
        },
        data: {
          isRead: true,
        },
      });

      return { success: true };
    },
  );
};

export default notificationsRoutes;
