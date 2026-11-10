import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { ZodError } from "zod";
import { prisma } from "./lib/prisma";
import { env } from "./lib/env";
import { AppError } from "./lib/errors";
import { assertSafeCookieAuthRequest } from "./lib/csrf";
import { readAccessToken } from "./lib/cookies";
import { apiCorsOptions } from "./lib/cors";
import { ensureMediaBucket } from "./lib/media";
import { MAX_MEDIA_UPLOAD_BYTES } from "./lib/media-policy";
import { isPlatformInMaintenance } from "./lib/platform-control";
import { closeQueues } from "./lib/queues";
import { closeRedisConnections, ensureRedisConnection, getRedisCommandClient, isRedisConfigured } from "./lib/redis";
import authPlugin from "./plugins/auth";
import socketPlugin from "./plugins/socket";
import registerModules from "./modules";
import { verifyAccessToken } from "./lib/security";
import { getActiveSessionUser } from "./lib/sessions";
import { serializeRequestForLogs } from "./lib/request-log-redaction";

function isZodValidationError(error: unknown): error is ZodError {
  return (
    error instanceof ZodError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { name?: unknown }).name === "ZodError")
  );
}

export async function buildApp() {
  const app = Fastify({
    trustProxy: true,
    connectionTimeout: 60_000,
    keepAliveTimeout: 75_000,
    requestTimeout: 10 * 60_000,
    logger: {
      level: env.NODE_ENV === "development" ? "debug" : "warn",
      serializers: { req: serializeRequestForLogs },
    },
  });

  console.log("[railway-startup] app: connecting Redis");
  const redisClient = getRedisCommandClient();
  const redisReady = await ensureRedisConnection(redisClient);
  console.log("[railway-startup] app: Redis connection step complete", { redisReady, redisConfigured: isRedisConfigured() });
  if (!redisReady && isRedisConfigured()) {
    app.log.warn("Redis is configured but unavailable. Continuing with single-process rate limiting and cache fallbacks.");
  }

  app.decorate("prisma", prisma);
  app.decorate("redis", redisReady ? redisClient : null);

  app.addHook("onRequest", async (request, reply) => {
    reply.header("X-Request-Id", request.id);
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(), payment=()");
  });

  await app.register(cookie);
  await app.register(cors, apiCorsOptions);
  await app.register(multipart, {
    limits: {
      fileSize: MAX_MEDIA_UPLOAD_BYTES,
      files: 1,
    },
  });
  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer", bodyLimit: 8 * 1024 * 1024 },
    (_request, body, done) => {
      done(null, body);
    },
  );
  await app.register(rateLimit, {
    global: true,
    max: env.RATE_LIMIT_MAX,
    timeWindow: `${env.RATE_LIMIT_WINDOW_SECONDS} seconds`,
    redis: app.redis ?? undefined,
    skipOnError: true,
    errorResponseBuilder(_request, context) {
      const error = new Error(
        "Too many requests are happening at once. Please wait a moment and try again.",
      ) as Error & {
        statusCode: number;
        code: string;
        error: string;
      };
      error.statusCode = context.statusCode;
      error.code = "TOO_MANY_REQUESTS";
      error.error = "TOO_MANY_REQUESTS";
      return error;
    },
    allowList(request) {
      const url = request.raw.url ?? request.url ?? "";
      return (
        url.startsWith("/health") ||
        url.startsWith("/docs") ||
        url.startsWith("/socket.io") ||
        url.startsWith("/v1/media/authz") ||
        (request.method === "GET" && url.startsWith("/v1/auth/session"))
      );
    },
    keyGenerator(request) {
      const accessToken = readAccessToken(request);
      const refreshToken =
        request.cookies?.nb_refresh_token ??
        (typeof request.body === "object" && request.body && "refreshToken" in request.body
          ? String((request.body as { refreshToken?: string }).refreshToken ?? "")
          : "");
      const userAgent = typeof request.headers["user-agent"] === "string" ? request.headers["user-agent"] : "unknown";
      const tokenFragment = accessToken?.slice(-16) || refreshToken?.slice(-16);

      return tokenFragment ? `${request.ip}:${tokenFragment}` : `${request.ip}:${userAgent.slice(0, 96)}`;
    },
  });
  app.addHook("preValidation", async (request) => {
    assertSafeCookieAuthRequest(request);

    if (
      request.method === "OPTIONS" ||
      request.url.startsWith("/health") ||
      request.url.startsWith("/docs") ||
      request.url.startsWith("/socket.io") ||
      request.url.startsWith("/storage/") ||
      request.url.startsWith("/v1/auth/") ||
      request.url.startsWith("/v1/platform/runtime") ||
      request.url.startsWith("/v1/operations/")
    ) {
      return;
    }

    if (!(await isPlatformInMaintenance(app.prisma))) {
      return;
    }

    const token = readAccessToken(request);
    if (token) {
      try {
        const claims = await verifyAccessToken(token);
        const user = await getActiveSessionUser(app.prisma, claims, {
          role: true,
        });
        if (user?.role === "ADMIN" || user?.role === "SUPER_ADMIN") {
          return;
        }
      } catch {
        // Continue to the maintenance response for invalid or expired sessions.
      }
    }

    throw new AppError(
      "NotsipBook is temporarily offline while we complete technical maintenance. Please try again shortly.",
      503,
      "MAINTENANCE_MODE",
    );
  });
  app.setErrorHandler((error, request, reply) => {
    if (
      typeof error === "object" &&
      error !== null &&
      ("error" in error || "statusCode" in error || "code" in error)
    ) {
      const rateLimitError = error as {
        error?: unknown;
        code?: unknown;
        statusCode?: unknown;
        message?: unknown;
      };
      if (
        rateLimitError.error === "TOO_MANY_REQUESTS" ||
        rateLimitError.code === "FST_ERR_RATE_LIMIT" ||
        rateLimitError.statusCode === 429
      ) {
        reply.status(429).send({
          error: "TOO_MANY_REQUESTS",
          requestId: request.id,
          message:
            typeof rateLimitError.message === "string"
              ? rateLimitError.message
              : "Too many requests are happening at once. Please wait a moment and try again.",
        });
        return;
      }
    }

    if (isZodValidationError(error)) {
      reply.status(400).send({
        error: "VALIDATION_ERROR",
        requestId: request.id,
        message: "Request validation failed.",
        details: error.flatten(),
      });
      return;
    }

    if (error instanceof AppError) {
      reply.status(error.statusCode).send({
        error: error.code,
        requestId: request.id,
        message: error.message,
        details: error.details,
      });
      return;
    }

    request.log.error(error);
    reply.status(500).send({
      error: "INTERNAL_SERVER_ERROR",
      requestId: request.id,
      message: "Something went wrong.",
    });
  });
  await app.register(swagger, {
    openapi: {
      info: {
        title: "NotsipBook API",
        version: "1.0.0",
      },
    },
  });
  await app.register(swaggerUi, {
    routePrefix: "/docs",
  });
  console.log("[railway-startup] app: ensuring media bucket");
  await ensureMediaBucket();
  console.log("[railway-startup] app: media bucket ready");
  await app.register(authPlugin);
  await app.register(socketPlugin);
  console.log("[railway-startup] app: registering modules");
  await registerModules(app);
  console.log("[railway-startup] app: modules registered");

  app.addHook("onClose", async () => {
    await closeQueues();
    await closeRedisConnections();
    await prisma.$disconnect();
  });

  return app;
}
