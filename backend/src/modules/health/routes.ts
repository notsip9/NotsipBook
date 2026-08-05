import type { FastifyPluginAsync } from "fastify";
import { env } from "../../lib/env";
import { ensureRedisConnection, isRedisConfigured } from "../../lib/redis";

const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/health", async (_request, reply) => {
    const redisClient = fastify.redis;
    let databaseStatus: "ready" | "degraded" = "ready";
    let redisStatus: "disabled" | "ready" | "degraded" = isRedisConfigured() ? "degraded" : "disabled";
    let redisProbe: string | null = null;

    try {
      await fastify.prisma.$queryRaw`SELECT 1`;
    } catch {
      databaseStatus = "degraded";
    }

    if (redisClient) {
      const redisReady = await ensureRedisConnection(redisClient);
      redisStatus = redisReady ? "ready" : "degraded";
      redisProbe = redisReady ? "SET" : null;
    }

    if (databaseStatus !== "ready") {
      reply.code(503);
    }

    return {
      status: databaseStatus === "ready" ? "ok" : "degraded",
      service: "notsipbook-api",
      timestamp: new Date().toISOString(),
      database: {
        status: databaseStatus,
      },
      redis: {
        configured: isRedisConfigured(),
        status: redisStatus,
        probe: redisProbe,
      },
      webrtc: {
        turnConfigured:
          env.WEBRTC_TURN_URLS.length > 0 &&
          Boolean(env.WEBRTC_TURN_SECRET || (env.WEBRTC_TURN_USERNAME && env.WEBRTC_TURN_CREDENTIAL)),
      },
    };
  });
};

export default healthRoutes;
