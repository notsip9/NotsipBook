import Fastify from "fastify";
import { ZodError } from "zod";
import { prisma } from "../../backend/src/lib/prisma";
import { env } from "../../backend/src/lib/env";
import { AppError } from "../../backend/src/lib/errors";
import routes from "./routes";

export async function buildWalletApp() {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === "development" ? "info" : "warn",
    },
  });

  app.decorate("prisma", prisma);
  app.addHook("onRequest", async (request, reply) => {
    reply.header("X-Request-Id", request.id);
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
  });
  await app.register(routes);

  app.setErrorHandler((error: any, request, reply) => {
    if (error instanceof ZodError) {
      reply.status(400).send({
        error: "VALIDATION_ERROR",
        requestId: request.id,
        message: "Request validation failed.",
        details: error.flatten(),
      });
      return;
    }

    if (error.code === "SERVICE_UNAVAILABLE" || error.statusCode === 503) {
      reply.status(503).send({
        error: "SERVICE_UNAVAILABLE",
        requestId: request.id,
        message: "The wallet service is temporarily unavailable. Please try again later.",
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

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  return app;
}
