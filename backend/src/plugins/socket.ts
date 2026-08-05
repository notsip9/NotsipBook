import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import type { UserRole } from "@prisma/client";
import { createAdapter } from "@socket.io/redis-adapter";
import { Server } from "socket.io";
import { env } from "../lib/env";
import { isAllowedOrigin } from "../lib/origins";
import { presenceStore } from "../lib/presence";
import {
  shouldBroadcastPresenceReinforcement,
  shouldRefreshStoredPresence,
} from "../lib/presence-policy";
import { parseRealtimeRoomEvent, REALTIME_EVENTS_CHANNEL } from "../lib/realtime-events";
import { createDedicatedRedisClient, ensureRedisConnection, getRedisPublisher, getRedisSubscriber } from "../lib/redis";
import { verifyAccessToken } from "../lib/security";
import { getActiveSessionUser, isAccessSessionActive } from "../lib/sessions";
import { areFriends } from "../lib/social";

type SocketAuthUser = {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  sessionId: string;
  sessionValidatedAt: number;
  mode: "foreground" | "background_calls";
};

type ActiveCallSignal = {
  callId: string;
  callerId: string;
  calleeId: string;
  chatId: string | null;
  createdAt: number;
};

const PRESENCE_ROOM_PREFIX = "presence:";
const ACTIVE_CALL_TTL_MS = 90_000;

function getPresenceRoom(userId: string) {
  return `${PRESENCE_ROOM_PREFIX}${userId}`;
}

function getActiveCallPeer(call: ActiveCallSignal | undefined, userId: string) {
  if (!call) {
    return null;
  }

  if (call.callerId === userId) {
    return call.calleeId;
  }

  if (call.calleeId === userId) {
    return call.callerId;
  }

  return null;
}

function getSocketPayloadObject(payload: unknown) {
  return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
}

function getSocketStringField(payload: unknown, field: string, maxLength = 256) {
  const object = getSocketPayloadObject(payload);
  const value = object?.[field];
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
}

function getSocketRecordField(payload: unknown, field: string) {
  const object = getSocketPayloadObject(payload);
  const value = object?.[field];
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function parseCookies(header: string | undefined) {
  return Object.fromEntries(
    (header ?? "")
      .split(";")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((entry) => {
        const [key, ...valueParts] = entry.split("=");
        return [key, decodeURIComponent(valueParts.join("="))];
      }),
  );
}

const socketPlugin: FastifyPluginAsync = async (fastify) => {
  const pendingOfflineTimers = new Map<string, NodeJS.Timeout>();
  const activeCalls = new Map<string, ActiveCallSignal>();
  const OFFLINE_BROADCAST_DELAY_MS = 6000;
  const io = new Server(fastify.server, {
    cors: {
      origin(origin, callback) {
        callback(isAllowedOrigin(origin) ? null : new Error("Origin not allowed"), isAllowedOrigin(origin));
      },
      credentials: true,
    },
    transports: ["websocket", "polling"],
    pingInterval: env.PRESENCE_HEARTBEAT_INTERVAL_SECONDS * 1000,
    pingTimeout: Math.max(30_000, env.PRESENCE_HEARTBEAT_INTERVAL_SECONDS * 1000 + 15_000),
    connectTimeout: 45_000,
    maxHttpBufferSize: 1024 * 1024,
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60_000,
      skipMiddlewares: false,
    },
  });

  const publisher = env.SOCKET_REDIS_ENABLED ? getRedisPublisher() : null;
  const subscriber = env.SOCKET_REDIS_ENABLED ? getRedisSubscriber() : null;
  const [publisherReady, subscriberReady] = await Promise.all([
    ensureRedisConnection(publisher),
    ensureRedisConnection(subscriber),
  ]);

  if (publisher && subscriber && publisherReady && subscriberReady) {
    io.adapter(createAdapter(publisher, subscriber));
  } else if (env.SOCKET_REDIS_ENABLED) {
    fastify.log.warn("Socket Redis adapter is unavailable; running without cross-process realtime fanout.");
  }

  const realtimeSubscriber = createDedicatedRedisClient("realtime-events");
  if (realtimeSubscriber && (await ensureRedisConnection(realtimeSubscriber))) {
    await realtimeSubscriber.subscribe(REALTIME_EVENTS_CHANNEL);
    realtimeSubscriber.on("message", async (channel, payload) => {
      if (channel !== REALTIME_EVENTS_CHANNEL) {
        return;
      }

      const event = parseRealtimeRoomEvent(payload);
      if (!event) {
        return;
      }

      const socketsInRoom = await io.in(event.room).allSockets();
      fastify.log.debug({ channel, room: event.room, event: event.event, sockets: socketsInRoom.size }, "realtime redis event received");
      io.to(event.room).emit(event.event, event.payload);
    });
  } else if (env.SOCKET_REDIS_ENABLED) {
    fastify.log.warn("Redis pub/sub is unavailable; realtime room relay is running in single-process mode.");
  }

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const token =
        (typeof socket.handshake.auth.token === "string" ? socket.handshake.auth.token : undefined) ??
        cookies.nb_access_token;

      if (!token) {
        return next(new Error("Unauthorized"));
      }

      const claims = await verifyAccessToken(token);
      const existingUser = await getActiveSessionUser(fastify.prisma, claims, {
        id: true,
      });

      if (!existingUser) {
        return next(new Error("Unauthorized"));
      }

      socket.data.user = {
        id: claims.sub,
        email: claims.email,
        username: claims.username,
        role: claims.role,
        sessionId: claims.sessionId,
        sessionValidatedAt: Date.now(),
        mode: socket.handshake.auth.mode === "background_calls" ? "background_calls" : "foreground",
      } satisfies SocketAuthUser;
      next();
    } catch (error) {
      next(error as Error);
    }
  });

  io.on("connection", async (socket) => {
    const user = socket.data.user as SocketAuthUser;
    const isBackgroundCallListener = user.mode === "background_calls";
    const memberChatIds = new Set<string>();
    const presenceAudienceUserIds = new Set<string>();
    const activeTypingChatIds = new Set<string>();
    const typingExpiryTimers = new Map<string, NodeJS.Timeout>();
    let presenceRefreshInterval: NodeJS.Timeout | null = null;
    let lastPresenceStorageRefreshAt = 0;
    let lastPresenceReinforcedAt = 0;
    let lastTypingPresenceReinforcedAt = 0;
    fastify.log.info({ socketId: socket.id, userId: user.id }, "socket connected");

    socket.use(async (_packet, next) => {
      const currentUser = socket.data.user as SocketAuthUser | undefined;
      if (!currentUser) {
        next(new Error("Unauthorized"));
        return;
      }

      if (Date.now() - currentUser.sessionValidatedAt < 30_000) {
        next();
        return;
      }

      const active = await isAccessSessionActive(fastify.prisma, {
        sub: currentUser.id,
        sessionId: currentUser.sessionId,
      });
      if (!active) {
        next(new Error("Unauthorized"));
        socket.disconnect(true);
        return;
      }

      currentUser.sessionValidatedAt = Date.now();
      next();
    });

    const clearPendingOfflineTimer = () => {
      const timeout = pendingOfflineTimers.get(user.id);
      if (!timeout) {
        return;
      }

      clearTimeout(timeout);
      pendingOfflineTimers.delete(user.id);
    };

    async function emitPresenceState(userIds: Iterable<string>) {
      const uniqueUserIds = Array.from(new Set(Array.from(userIds).filter((userId) => userId !== user.id)));
      if (uniqueUserIds.length === 0) {
        return;
      }

      const presenceStates = await Promise.all(
        uniqueUserIds.map(async (userId) => ({
          userId,
          online: await presenceStore.isOnline(userId),
        })),
      );
      const offlineUserIds = presenceStates.filter((entry) => !entry.online).map((entry) => entry.userId);
      const lastActiveRows =
        offlineUserIds.length > 0
          ? await fastify.prisma.user.findMany({
              where: {
                id: {
                  in: offlineUserIds,
                },
              },
              select: {
                id: true,
                lastActive: true,
              },
            })
          : [];
      const lastActiveByUserId = new Map(lastActiveRows.map((row) => [row.id, row.lastActive?.toISOString() ?? null]));

      socket.emit("presence_state", {
        users: presenceStates.map((entry) => ({
          ...entry,
          lastActive: entry.online ? null : lastActiveByUserId.get(entry.userId) ?? null,
        })),
      });
    }

    function broadcastUserOnline() {
      io.to(getPresenceRoom(user.id)).emit("user_online", { userId: user.id });
    }

    function rebroadcastUserOnline(delayMs: number) {
      setTimeout(() => {
        void presenceStore
          .isOnline(user.id)
          .then((online) => {
            if (online) {
              broadcastUserOnline();
            }
          })
          .catch(() => undefined);
      }, delayMs);
    }

    async function reinforcePresence(reason: string) {
      if (isBackgroundCallListener) {
        return;
      }

      clearPendingOfflineTimer();
      const now = Date.now();
      if (
        shouldRefreshStoredPresence({
          reason,
          lastRefreshedAt: lastPresenceStorageRefreshAt,
          now,
          ttlSeconds: env.PRESENCE_TTL_SECONDS,
        })
      ) {
        await presenceStore.touch(user.id, socket.id);
        lastPresenceStorageRefreshAt = now;
      }

      if (!shouldBroadcastPresenceReinforcement(reason)) {
        return;
      }

      const isTypingActivity = reason === "typing_start";
      const lastReinforcedAt = isTypingActivity ? lastTypingPresenceReinforcedAt : lastPresenceReinforcedAt;
      if (now - lastReinforcedAt < 5_000) {
        return;
      }

      if (isTypingActivity) {
        lastTypingPresenceReinforcedAt = now;
      } else {
        lastPresenceReinforcedAt = now;
      }
      fastify.log.debug({ socketId: socket.id, userId: user.id, reason }, "socket presence reinforced");
      broadcastUserOnline();
    }

    if (!isBackgroundCallListener) {
      clearPendingOfflineTimer();
    }

    async function ensureSocketChatMembership(chatId: string) {
      if (!memberChatIds.has(chatId)) {
        const member = await fastify.prisma.chatMember.findUnique({
          where: {
            chatId_userId: {
              chatId,
              userId: user.id,
            },
          },
          select: {
            chatId: true,
          },
        });

        if (!member) {
          return false;
        }

        memberChatIds.add(chatId);
        socket.join(`chat:${chatId}`);
      }

      return true;
    }

    function buildTypingPayload(chatId: string) {
      return {
        chatId,
        userId: user.id,
        username: user.username,
      };
    }

    async function emitTypingState(chatId: string, eventName: "typing_start" | "typing_stop") {
      if (!(await ensureSocketChatMembership(chatId))) {
        return false;
      }

      socket.to(`chat:${chatId}`).emit(eventName, buildTypingPayload(chatId));
      return true;
    }

    function clearTypingExpiry(chatId: string) {
      const timer = typingExpiryTimers.get(chatId);
      if (!timer) {
        return;
      }

      clearTimeout(timer);
      typingExpiryTimers.delete(chatId);
    }

    function clearAllTypingExpiries() {
      typingExpiryTimers.forEach((timer) => clearTimeout(timer));
      typingExpiryTimers.clear();
    }

    function scheduleTypingExpiry(chatId: string) {
      clearTypingExpiry(chatId);
      typingExpiryTimers.set(
        chatId,
        setTimeout(() => {
          typingExpiryTimers.delete(chatId);
          if (!activeTypingChatIds.delete(chatId)) {
            return;
          }

          void emitTypingState(chatId, "typing_stop").catch(() => undefined);
        }, 6_500),
      );
    }

    async function handleTypingStart(chatId: string, ack?: (payload: { ok: boolean; chatId: string; active: boolean; at: string }) => void) {
      try {
        const joined = await ensureSocketChatMembership(chatId);
        if (!joined) {
          ack?.({ ok: false, chatId, active: false, at: new Date().toISOString() });
          return;
        }

        await reinforcePresence("typing_start").catch(() => undefined);
        activeTypingChatIds.add(chatId);
        scheduleTypingExpiry(chatId);
        socket.to(`chat:${chatId}`).emit("typing_start", buildTypingPayload(chatId));
        ack?.({ ok: true, chatId, active: true, at: new Date().toISOString() });
      } catch (error) {
        fastify.log.error({ error, socketId: socket.id, userId: user.id, chatId }, "socket typing_start failed");
        activeTypingChatIds.delete(chatId);
        clearTypingExpiry(chatId);
        ack?.({ ok: false, chatId, active: false, at: new Date().toISOString() });
      }
    }

    async function handleTypingStop(chatId: string, ack?: (payload: { ok: boolean; chatId: string; active: boolean; at: string }) => void) {
      try {
        const wasTyping = activeTypingChatIds.delete(chatId);
        clearTypingExpiry(chatId);
        await reinforcePresence("typing_stop").catch(() => undefined);

        if (wasTyping) {
          await emitTypingState(chatId, "typing_stop");
        }

        ack?.({ ok: true, chatId, active: false, at: new Date().toISOString() });
      } catch (error) {
        fastify.log.error({ error, socketId: socket.id, userId: user.id, chatId }, "socket typing_stop failed");
        ack?.({ ok: false, chatId, active: false, at: new Date().toISOString() });
      }
    }

    async function refreshPresenceAudience() {
      const [friendRows, chatAudienceRows] = await Promise.all([
        fastify.prisma.friendship.findMany({
          where: {
            status: "ACCEPTED",
            OR: [{ requesterId: user.id }, { receiverId: user.id }],
          },
          select: {
            requesterId: true,
            receiverId: true,
          },
        }),
        fastify.prisma.chatMember.findMany({
          where: {
            userId: {
              not: user.id,
            },
            chat: {
              members: {
                some: {
                  userId: user.id,
                },
              },
            },
          },
          select: {
            userId: true,
          },
          distinct: ["userId"],
        }),
      ]);

      const nextAudienceIds = new Set<string>([
        ...friendRows.map((friendship) => (friendship.requesterId === user.id ? friendship.receiverId : friendship.requesterId)),
        ...chatAudienceRows.map((membership) => membership.userId),
      ]);

      for (const watchedUserId of Array.from(presenceAudienceUserIds)) {
        if (nextAudienceIds.has(watchedUserId)) {
          continue;
        }

        presenceAudienceUserIds.delete(watchedUserId);
        socket.leave(getPresenceRoom(watchedUserId));
      }

      for (const watchedUserId of Array.from(nextAudienceIds)) {
        if (presenceAudienceUserIds.has(watchedUserId)) {
          continue;
        }

        presenceAudienceUserIds.add(watchedUserId);
        socket.join(getPresenceRoom(watchedUserId));
      }

      await emitPresenceState(nextAudienceIds);
    }

    socket.on("join_chat", async (payload: unknown, ack?: (payload: { ok: boolean; chatId: string; at: string }) => void) => {
      const chatId = getSocketStringField(payload, "chatId");
      if (!chatId) {
        ack?.({ ok: false, chatId: "", at: new Date().toISOString() });
        return;
      }

      try {
        const joined = await ensureSocketChatMembership(chatId);
        fastify.log.debug({ socketId: socket.id, userId: user.id, chatId, joined }, "socket join_chat");
        if (joined) {
          await reinforcePresence("join_chat").catch(() => undefined);
          await refreshPresenceAudience().catch(() => undefined);
        }
        ack?.({ ok: joined, chatId, at: new Date().toISOString() });
      } catch (error) {
        fastify.log.error({ error, socketId: socket.id, userId: user.id, chatId }, "socket join_chat failed");
        ack?.({ ok: false, chatId, at: new Date().toISOString() });
      }
    });

    socket.on("leave_chat", (payload: unknown, ack?: (payload: { ok: boolean; chatId: string; at: string }) => void) => {
      const chatId = getSocketStringField(payload, "chatId");
      if (!chatId) {
        ack?.({ ok: false, chatId: "", at: new Date().toISOString() });
        return;
      }

      fastify.log.debug({ socketId: socket.id, userId: user.id, chatId }, "socket leave_chat");
      if (activeTypingChatIds.delete(chatId)) {
        socket.to(`chat:${chatId}`).emit("typing_stop", buildTypingPayload(chatId));
      }
      clearTypingExpiry(chatId);
      socket.leave(`chat:${chatId}`);
      ack?.({ ok: true, chatId, at: new Date().toISOString() });
    });

    socket.on("typing_start", (payload: unknown, ack?: (payload: { ok: boolean; chatId: string; active: boolean; at: string }) => void) => {
      const chatId = getSocketStringField(payload, "chatId");
      if (!chatId) {
        ack?.({ ok: false, chatId: "", active: false, at: new Date().toISOString() });
        return;
      }

      void handleTypingStart(chatId, ack);
    });

    socket.on("typing_stop", (payload: unknown, ack?: (payload: { ok: boolean; chatId: string; active: boolean; at: string }) => void) => {
      const chatId = getSocketStringField(payload, "chatId");
      if (!chatId) {
        ack?.({ ok: false, chatId: "", active: false, at: new Date().toISOString() });
        return;
      }

      void handleTypingStop(chatId, ack);
    });

    socket.on("presence_ping", async (_payload: { at?: string } | undefined, ack?: (payload: { ok: true; online: true }) => void) => {
      await reinforcePresence("presence_ping");
      ack?.({ ok: true, online: true });
    });

    socket.on(
      "call_offer",
      async (payload: unknown) => {
        const targetUserId = getSocketStringField(payload, "targetUserId");
        const callId = getSocketStringField(payload, "callId");
        const chatId = getSocketStringField(payload, "chatId");
        const callType = getSocketStringField(payload, "callType", 16);
        const offer = getSocketRecordField(payload, "offer");
        if (!targetUserId || !callId || !offer || (callType !== "VOICE" && callType !== "VIDEO")) {
          return;
        }

        if (targetUserId === user.id) {
          return;
        }

        if (chatId) {
          const memberships = await fastify.prisma.chatMember.findMany({
            where: {
              chatId,
              userId: {
                in: [user.id, targetUserId],
              },
            },
            select: {
              userId: true,
            },
          });

          if (memberships.length < 2) {
            return;
          }
        } else if (!(await areFriends(fastify.prisma, user.id, targetUserId))) {
          return;
        }

        activeCalls.set(callId, {
          callId,
          callerId: user.id,
          calleeId: targetUserId,
          chatId: chatId ?? null,
          createdAt: Date.now(),
        });
        setTimeout(() => {
          activeCalls.delete(callId);
        }, ACTIVE_CALL_TTL_MS);

        io.to(`user:${targetUserId}`).emit("call_offer", {
          callId,
          chatId: chatId ?? null,
          callType,
          callerId: user.id,
          callerUsername: user.username,
          offer,
        });
      },
    );

    socket.on(
      "call_answer",
      async (payload: unknown) => {
        const targetUserId = getSocketStringField(payload, "targetUserId");
        const callId = getSocketStringField(payload, "callId");
        const answer = getSocketRecordField(payload, "answer");
        if (!targetUserId || !callId || !answer) {
          return;
        }

        const activeCall = activeCalls.get(callId);
        if (!activeCall || Date.now() - activeCall.createdAt > ACTIVE_CALL_TTL_MS) {
          activeCalls.delete(callId);
          return;
        }

        const expectedPeer = getActiveCallPeer(activeCall, user.id);
        if (!expectedPeer || expectedPeer !== targetUserId) {
          return;
        }

        io.to(`user:${targetUserId}`).emit("call_answer", {
          callId,
          answer,
          responderId: user.id,
          responderUsername: user.username,
        });
      },
    );

    socket.on(
      "call_ice_candidate",
      async (payload: unknown) => {
        const targetUserId = getSocketStringField(payload, "targetUserId");
        const callId = getSocketStringField(payload, "callId");
        const candidate = getSocketRecordField(payload, "candidate");
        if (!targetUserId || !callId || !candidate) {
          return;
        }

        const activeCall = activeCalls.get(callId);
        if (!activeCall || Date.now() - activeCall.createdAt > ACTIVE_CALL_TTL_MS) {
          activeCalls.delete(callId);
          return;
        }

        const expectedPeer = getActiveCallPeer(activeCall, user.id);
        if (!expectedPeer || expectedPeer !== targetUserId) {
          return;
        }

        io.to(`user:${targetUserId}`).emit("call_ice_candidate", {
          callId,
          candidate,
          senderId: user.id,
        });
      },
    );

    socket.on(
      "call_hangup",
      async (payload: unknown) => {
        const targetUserId = getSocketStringField(payload, "targetUserId");
        const callId = getSocketStringField(payload, "callId");
        const reason = getSocketStringField(payload, "reason", 120) ?? undefined;
        if (!targetUserId || !callId) {
          return;
        }

        const activeCall = activeCalls.get(callId);
        if (!activeCall || Date.now() - activeCall.createdAt > ACTIVE_CALL_TTL_MS) {
          activeCalls.delete(callId);
          return;
        }

        const expectedPeer = getActiveCallPeer(activeCall, user.id);
        if (!expectedPeer || expectedPeer !== targetUserId) {
          return;
        }

        activeCalls.delete(callId);
        io.to(`user:${targetUserId}`).emit("call_hangup", {
          callId,
          senderId: user.id,
          reason: reason ?? "ended",
        });
      },
    );

    socket.on("disconnect", async () => {
      fastify.log.info({ socketId: socket.id, userId: user.id }, "socket disconnecting");
      activeTypingChatIds.forEach((chatId) => {
        socket.to(`chat:${chatId}`).emit("typing_stop", buildTypingPayload(chatId));
      });
      activeTypingChatIds.clear();
      clearAllTypingExpiries();
      if (presenceRefreshInterval) {
        clearInterval(presenceRefreshInterval);
        presenceRefreshInterval = null;
      }
      if (isBackgroundCallListener) {
        return;
      }

      await presenceStore.remove(user.id, socket.id);
      clearPendingOfflineTimer();

      const stillOnline = await presenceStore.isOnline(user.id);
      if (stillOnline) {
        return;
      }

      pendingOfflineTimers.set(
        user.id,
        setTimeout(() => {
          pendingOfflineTimers.delete(user.id);
          void (async () => {
            if (await presenceStore.isOnline(user.id)) {
              return;
            }

            try {
              const lastActive = new Date();
              await fastify.prisma.user.updateMany({
                where: { id: user.id },
                data: {
                  isOnline: false,
                  lastActive,
                },
              });

              io.to(getPresenceRoom(user.id)).emit("user_offline", { userId: user.id, lastActive: lastActive.toISOString() });
            } catch (error) {
              fastify.log.error(error, "Failed to persist socket disconnect state.");
            }
          })();
        }, OFFLINE_BROADCAST_DELAY_MS),
      );
    });

    socket.join(`user:${user.id}`);
    socket.join(`session:${user.sessionId}`);
    fastify.log.debug({ socketId: socket.id, userId: user.id }, "joined user room");

    void (async () => {
      if (isBackgroundCallListener) {
        return;
      }

      const memberships = await fastify.prisma.chatMember.findMany({
        where: {
          userId: user.id,
        },
        select: {
          chatId: true,
        },
      });
      memberships.forEach((membership) => {
        memberChatIds.add(membership.chatId);
        socket.join(`chat:${membership.chatId}`);
      });
      await refreshPresenceAudience();
      presenceRefreshInterval = setInterval(() => {
        void refreshPresenceAudience().catch(() => undefined);
      }, 120_000);

      clearPendingOfflineTimer();
      const becameOnline = await presenceStore.add(user.id, socket.id);
      lastPresenceStorageRefreshAt = Date.now();

      const pendingDeliveredMessages = await fastify.prisma.message.findMany({
        where: {
          senderId: {
            not: user.id,
          },
          chat: {
            members: {
              some: {
                userId: user.id,
              },
            },
          },
          hiddenBy: {
            none: {
              userId: user.id,
            },
          },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          reads: {
            none: {
              userId: user.id,
            },
          },
        },
        select: {
          id: true,
          chatId: true,
          senderId: true,
          metadata: true,
        },
      });

      for (const message of pendingDeliveredMessages) {
        const metadata =
          message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
            ? (message.metadata as Record<string, unknown>)
            : {};
        const deliveredTo = Array.isArray(metadata.deliveredTo)
          ? metadata.deliveredTo.filter((value): value is string => typeof value === "string")
          : [];

        if (deliveredTo.includes(user.id)) {
          continue;
        }

        await fastify.prisma.message.update({
          where: { id: message.id },
          data: {
            metadata: {
              ...metadata,
              deliveredTo: [...deliveredTo, user.id],
            },
          },
        });

        io.to(`user:${message.senderId}`).emit("message_delivered", {
          chatId: message.chatId,
          messageId: message.id,
          userIds: [user.id],
          deliveredAt: new Date().toISOString(),
        });
      }

      if (becameOnline) {
        await fastify.prisma.user.updateMany({
          where: { id: user.id },
          data: {
            isOnline: true,
            lastActive: new Date(),
          },
        });

        broadcastUserOnline();
        rebroadcastUserOnline(1_500);
      }
    })().catch((error) => {
      fastify.log.error(error, "Socket initialization failed.");
    });
  });

  fastify.decorate("io", io);

  fastify.addHook("onClose", async () => {
    if (realtimeSubscriber) {
      await realtimeSubscriber.unsubscribe(REALTIME_EVENTS_CHANNEL).catch(() => undefined);
      await realtimeSubscriber.quit().catch(() => realtimeSubscriber.disconnect());
    }
    await io.close();
  });
};

export default fp(socketPlugin);
