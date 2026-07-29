import type { PrismaClient } from "@prisma/client";
import type { Server as SocketIOServer } from "socket.io";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Redis as RedisClient } from "ioredis";
import type { AccessTokenClaims } from "../lib/security";
import type { OperationsPermission } from "../lib/operations-permissions";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
    io: SocketIOServer;
    redis: RedisClient | null;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authorize: (
      roles: AccessTokenClaims["role"][],
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authorizePermission: (
      permission: OperationsPermission,
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }

  interface FastifyRequest {
    authUser: AccessTokenClaims | null;
  }
}
