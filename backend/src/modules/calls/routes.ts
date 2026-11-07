import type { FastifyPluginAsync } from "fastify";
import { CallStatus, CallType, Prisma } from "@prisma/client";
import { z } from "zod";
import { sanitizeCallMetadata } from "../../lib/call-metadata";
import { createNotification } from "../../lib/notifications";
import { createSystemChatMessage, getMessagePayload, serializeMessage } from "../../lib/messages";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { env } from "../../lib/env";
import { areFriends, assertChatMember } from "../../lib/social";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";

const callLogSchema = z.object({
  receiverId: z.string().uuid().optional(),
  chatId: z.string().uuid().nullish(),
  callType: z.nativeEnum(CallType),
  status: z.nativeEnum(CallStatus),
  startedAt: z.coerce.date(),
  endedAt: z.coerce.date().optional(),
  metadata: z.record(z.string(), z.json()).optional(),
});

const updateCallSchema = z.object({
  status: z.nativeEnum(CallStatus).optional(),
  endedAt: z.coerce.date().optional(),
  metadata: z.record(z.string(), z.json()).optional(),
});

const callsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/calls/history",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z.object({ page: z.string().optional(), limit: z.string().optional() }).parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const userId = request.authUser!.sub;

      const where = {
        OR: [{ callerId: userId }, { receiverId: userId }],
      };

      const [items, total] = await Promise.all([
        fastify.prisma.call.findMany({
          where,
          include: {
            caller: {
              select: {
                id: true,
                username: true,
                profilePictureUrl: true,
              },
            },
            receiver: {
              select: {
                id: true,
                username: true,
                profilePictureUrl: true,
              },
            },
          },
          orderBy: { startedAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.call.count({ where }),
      ]);

      return {
        items,
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.post(
    "/calls/log",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = callLogSchema.parse(request.body);
      const callerId = request.authUser!.sub;
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        body.callType === CallType.VIDEO ? "calls.video" : "calls.voice",
        "Calling is temporarily unavailable.",
      );

      if (!body.receiverId && !body.chatId) {
        throw badRequest("Calls must target a chat or a specific recipient.");
      }

      if (body.receiverId === callerId) {
        throw badRequest("You cannot call yourself.");
      }

      if (body.chatId) {
        await assertChatMember(fastify.prisma, body.chatId, callerId);

        if (body.receiverId) {
          const receiverMembership = await fastify.prisma.chatMember.findUnique({
            where: {
              chatId_userId: {
                chatId: body.chatId,
                userId: body.receiverId,
              },
            },
            select: {
              userId: true,
            },
          });

          if (!receiverMembership) {
            throw forbidden("Call recipient is not part of that chat.");
          }
        }
      } else if (body.receiverId && !(await areFriends(fastify.prisma, callerId, body.receiverId))) {
        throw forbidden("You can only start direct calls with friends.");
      }

      const call = await fastify.prisma.call.create({
        data: {
          callerId,
          receiverId: body.receiverId,
          chatId: body.chatId,
          callType: body.callType,
          status: body.status,
          startedAt: body.startedAt,
          endedAt: body.endedAt,
          metadata: sanitizeCallMetadata(body.metadata),
          ringtoneUrl: env.DEFAULT_CALL_RINGTONE_URL,
          wakeScreen: true,
        },
        include: {
          caller: {
            select: {
              id: true,
              username: true,
            },
          },
          receiver: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      });

      if (body.receiverId && body.receiverId !== callerId) {
        fastify.io.to(`user:${body.receiverId}`).emit("calling_system", {
          callId: call.id,
          callerId,
          callerUsername: call.caller.username,
          chatId: body.chatId,
          callType: body.callType,
          ringtoneUrl: env.DEFAULT_CALL_RINGTONE_URL,
          wakeScreen: true,
        });

        await createNotification(fastify, {
          userId: body.receiverId,
          actorId: callerId,
          type: "CALL",
          data: { callId: call.id, callType: body.callType, status: body.status },
        });
      }

      return { call };
    },
  );

  fastify.patch(
    "/calls/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = updateCallSchema.parse(request.body);
      const userId = request.authUser!.sub;

      const existingCall = await fastify.prisma.call.findFirst({
        where: {
          id: params.id,
          OR: [{ callerId: userId }, { receiverId: userId }],
        },
      });

      if (!existingCall) {
        throw notFound("Call not found.");
      }

      const updatedCall = await fastify.prisma.call.update({
        where: { id: params.id },
        data: {
          status: body.status ?? existingCall.status,
          endedAt: body.endedAt ?? existingCall.endedAt,
          metadata: {
            ...(existingCall.metadata as Record<string, unknown>),
            ...sanitizeCallMetadata(body.metadata),
          } as Prisma.InputJsonObject,
        },
      });

      const terminalStatuses = new Set<CallStatus>([
        CallStatus.COMPLETED,
        CallStatus.REJECTED,
        CallStatus.CANCELLED,
        CallStatus.MISSED,
      ]);

      const metadata = (updatedCall.metadata ?? {}) as Record<string, unknown>;
      if (updatedCall.chatId && terminalStatuses.has(updatedCall.status) && !metadata.timelineLogged) {
        const durationSeconds =
          updatedCall.endedAt && updatedCall.startedAt
            ? Math.max(0, Math.floor((updatedCall.endedAt.getTime() - updatedCall.startedAt.getTime()) / 1000))
            : null;

        const systemMessage = await createSystemChatMessage(fastify.prisma, {
          chatId: updatedCall.chatId,
          senderId: updatedCall.callerId,
          content:
            updatedCall.status === CallStatus.MISSED
              ? `Missed ${updatedCall.callType.toLowerCase()} call`
              : `${updatedCall.callType === CallType.VIDEO ? "Video" : "Voice"} call`,
          metadata: {
            eventType: "call",
            callId: updatedCall.id,
            callType: updatedCall.callType,
            callStatus: updatedCall.status,
            callerId: updatedCall.callerId,
            receiverId: updatedCall.receiverId,
            durationSeconds,
            startedAt: updatedCall.startedAt.toISOString(),
            endedAt: updatedCall.endedAt?.toISOString() ?? null,
          },
          createdAt: updatedCall.endedAt ?? updatedCall.startedAt,
        });
        const payload = serializeMessage(await getMessagePayload(fastify.prisma, systemMessage.id, userId), userId);
        const members = await fastify.prisma.chatMember.findMany({
          where: { chatId: updatedCall.chatId },
          select: { userId: true },
        });
        members.forEach((member) => {
          fastify.io.to(`user:${member.userId}`).emit("message_receive", payload);
        });

        await fastify.prisma.call.update({
          where: { id: updatedCall.id },
          data: {
            metadata: {
              ...metadata,
              timelineLogged: true,
            },
          },
        });
      }

      const peerId = updatedCall.callerId === userId ? updatedCall.receiverId : updatedCall.callerId;
      if (peerId) {
        fastify.io.to(`user:${peerId}`).emit("calling_system_update", {
          callId: updatedCall.id,
          chatId: updatedCall.chatId,
          status: updatedCall.status,
          endedAt: updatedCall.endedAt?.toISOString() ?? null,
          metadata: updatedCall.metadata,
        });
      }

      return { call: updatedCall };
    },
  );
};

export default callsRoutes;
