import fp from "fastify-plugin";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { readAccessToken } from "../lib/cookies";
import { forbidden, unauthorized } from "../lib/errors";
import { userHasOperationsPermission } from "../lib/operations-permissions";
import { verifyAccessToken } from "../lib/security";
import { getActiveSessionUser } from "../lib/sessions";

async function authenticateRequest(request: FastifyRequest, _reply: FastifyReply) {
  const token = readAccessToken(request);
  if (!token) {
    throw unauthorized();
  }

  try {
    const claims = await verifyAccessToken(token);
    const user = await getActiveSessionUser(request.server.prisma, claims, {
      id: true,
      username: true,
      email: true,
      role: true,
    });

    if (!user) {
      throw unauthorized();
    }

    request.authUser = {
      ...claims,
      email: user.email,
      username: user.username,
      role: user.role,
    };
  } catch {
    throw unauthorized();
  }
}

const authPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest("authUser", null);
  fastify.decorate("authenticate", authenticateRequest as typeof fastify.authenticate);
  fastify.decorate("authorize", (roles) => async (request, reply) => {
    await fastify.authenticate(request, reply);
    if (!request.authUser || !roles.includes(request.authUser.role)) {
      throw forbidden();
    }
  });
  fastify.decorate("authorizePermission", (permission) => async (request, reply) => {
    await fastify.authenticate(request, reply);
    if (
      !request.authUser ||
      !(await userHasOperationsPermission(fastify.prisma, request.authUser.sub, permission))
    ) {
      throw forbidden();
    }
  });
};

export default fp(authPlugin);
