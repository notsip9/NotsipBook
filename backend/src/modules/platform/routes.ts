import type { FastifyPluginAsync } from "fastify";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { writeAuditLogSafe } from "../../lib/audit-log";
import { badRequest } from "../../lib/errors";
import {
  CORE_FEATURES,
  DEFAULT_MAINTENANCE_MESSAGE,
  getPlatformRuntime,
  PLATFORM_MODULES,
} from "../../lib/platform-control";
import { operationsPermissions } from "../../lib/operations-permissions";
import { env } from "../../lib/env";

const writeRateLimit = {
  max: 30,
  timeWindow: "1 minute",
} as const;

const featureKeySchema = z.string().trim().regex(/^[a-z0-9][a-z0-9._-]{1,119}$/);
const targetSchema = z.enum(["WEB", "ANDROID", "IOS", "ALL"]);

const releaseSelect = {
  id: true,
  target: true,
  versionLabel: true,
  notes: true,
  status: true,
  provider: true,
  externalId: true,
  errorMessage: true,
  requestedById: true,
  dispatchedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

async function dispatchGitHubWorkflow(input: {
  target: string;
  versionLabel?: string;
  notes?: string;
}) {
  if (!env.RELEASE_GITHUB_REPOSITORY || !env.RELEASE_GITHUB_TOKEN) {
    return {
      provider: null,
      status: "BLOCKED",
      externalId: null,
      errorMessage:
        "Release automation is not configured. Set RELEASE_GITHUB_REPOSITORY and RELEASE_GITHUB_TOKEN on the API service.",
    };
  }

  const workflow = env.RELEASE_GITHUB_WORKFLOW;
  const ref = env.RELEASE_GITHUB_REF;
  const response = await fetch(
    `https://api.github.com/repos/${env.RELEASE_GITHUB_REPOSITORY}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${env.RELEASE_GITHUB_TOKEN}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "NotsipBook-Operations",
      },
      body: JSON.stringify({
        ref,
        inputs: {
          target: input.target,
          version_label: input.versionLabel ?? "",
          notes: input.notes ?? "",
        },
      }),
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    return {
      provider: "github",
      status: "FAILED",
      externalId: null,
      errorMessage: `GitHub rejected the release request (${response.status}).${detail ? ` ${detail.slice(0, 240)}` : ""}`,
    };
  }

  return {
    provider: "github",
    status: "DISPATCHED",
    externalId: `${env.RELEASE_GITHUB_REPOSITORY}/${workflow}@${ref}`,
    errorMessage: null,
  };
}

const platformRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/platform/runtime", async () => getPlatformRuntime(fastify.prisma));

  fastify.get(
    "/operations/platform",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformView),
    },
    async () => ({
      runtime: await getPlatformRuntime(fastify.prisma),
      coreFeatures: CORE_FEATURES,
      modules: PLATFORM_MODULES,
      releaseAutomation: {
        configured: Boolean(env.RELEASE_GITHUB_REPOSITORY && env.RELEASE_GITHUB_TOKEN),
        repository: env.RELEASE_GITHUB_REPOSITORY ?? null,
        workflow: env.RELEASE_GITHUB_WORKFLOW,
        ref: env.RELEASE_GITHUB_REF,
      },
      releases: await fastify.prisma.releaseRequest.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        select: releaseSelect,
      }),
    }),
  );

  fastify.patch(
    "/operations/platform/maintenance",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformManage),
      config: { rateLimit: writeRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          enabled: z.boolean(),
          message: z.string().trim().min(10).max(500).optional(),
        })
        .parse(request.body);
      const message = body.message ?? DEFAULT_MAINTENANCE_MESSAGE;

      await fastify.prisma.$transaction([
        fastify.prisma.platformSetting.upsert({
          where: { key: "maintenance.enabled" },
          update: {
            category: "Availability",
            label: "Maintenance mode",
            description: "Temporarily stop normal user API access while administrators can still work.",
            value: body.enabled,
            updatedById: request.authUser!.sub,
          },
          create: {
            key: "maintenance.enabled",
            category: "Availability",
            label: "Maintenance mode",
            description: "Temporarily stop normal user API access while administrators can still work.",
            value: body.enabled,
            updatedById: request.authUser!.sub,
          },
        }),
        fastify.prisma.platformSetting.upsert({
          where: { key: "maintenance.message" },
          update: {
            category: "Availability",
            label: "Maintenance message",
            description: "Message shown to users while maintenance mode is active.",
            value: message,
            updatedById: request.authUser!.sub,
          },
          create: {
            key: "maintenance.message",
            category: "Availability",
            label: "Maintenance message",
            description: "Message shown to users while maintenance mode is active.",
            value: message,
            updatedById: request.authUser!.sub,
          },
        }),
      ]);

      await writeAuditLogSafe(fastify, {
        request,
        action: body.enabled ? "platform.maintenance.enabled" : "platform.maintenance.disabled",
        entityType: "platform_setting",
        entityId: "maintenance.enabled",
        metadata: { message },
      });

      return { runtime: await getPlatformRuntime(fastify.prisma) };
    },
  );

  fastify.post(
    "/operations/platform/features",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformManage),
      config: { rateLimit: writeRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          key: featureKeySchema,
          name: z.string().trim().min(2).max(120),
          description: z.string().trim().min(10).max(500),
          category: z.string().trim().min(2).max(80),
          enabled: z.boolean().default(true),
        })
        .parse(request.body);
      if (CORE_FEATURES.some((feature) => feature.key === body.key)) {
        throw badRequest("Core features already exist. Edit the existing feature instead.");
      }

      const feature = await fastify.prisma.managedFeature.create({
        data: {
          ...body,
          createdById: request.authUser!.sub,
          updatedById: request.authUser!.sub,
        },
      });
      await writeAuditLogSafe(fastify, {
        request,
        action: "platform.feature.created",
        entityType: "managed_feature",
        entityId: feature.id,
        metadata: { key: feature.key, enabled: feature.enabled },
      });
      return { feature, runtime: await getPlatformRuntime(fastify.prisma) };
    },
  );

  fastify.patch(
    "/operations/platform/features/:key",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformManage),
      config: { rateLimit: writeRateLimit },
    },
    async (request) => {
      const params = z.object({ key: featureKeySchema }).parse(request.params);
      const body = z
        .object({
          name: z.string().trim().min(2).max(120).optional(),
          description: z.string().trim().min(10).max(500).optional(),
          category: z.string().trim().min(2).max(80).optional(),
          enabled: z.boolean().optional(),
        })
        .parse(request.body);
      const core = CORE_FEATURES.find((feature) => feature.key === params.key);
      const feature = await fastify.prisma.managedFeature.upsert({
        where: { key: params.key },
        update: {
          ...body,
          updatedById: request.authUser!.sub,
        },
        create: {
          key: params.key,
          name: body.name ?? core?.name ?? params.key,
          description: body.description ?? core?.description ?? "Managed platform feature.",
          category: body.category ?? core?.category ?? "Custom",
          enabled: body.enabled ?? true,
          isCore: Boolean(core),
          createdById: request.authUser!.sub,
          updatedById: request.authUser!.sub,
        },
      });
      await writeAuditLogSafe(fastify, {
        request,
        action: "platform.feature.updated",
        entityType: "managed_feature",
        entityId: feature.id,
        metadata: { key: feature.key, changes: body },
      });
      return { feature, runtime: await getPlatformRuntime(fastify.prisma) };
    },
  );

  fastify.delete(
    "/operations/platform/features/:key",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformManage),
      config: { rateLimit: writeRateLimit },
    },
    async (request) => {
      const params = z.object({ key: featureKeySchema }).parse(request.params);
      if (CORE_FEATURES.some((feature) => feature.key === params.key)) {
        throw badRequest("Core features cannot be deleted. Turn them off instead.");
      }
      const feature = await fastify.prisma.managedFeature.findUnique({
        where: { key: params.key },
        select: { id: true },
      });
      if (feature) {
        await fastify.prisma.managedFeature.delete({ where: { id: feature.id } });
        await writeAuditLogSafe(fastify, {
          request,
          action: "platform.feature.deleted",
          entityType: "managed_feature",
          entityId: feature.id,
          metadata: { key: params.key },
        });
      }
      return { runtime: await getPlatformRuntime(fastify.prisma) };
    },
  );

  fastify.post(
    "/operations/platform/releases",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformManage),
      config: { rateLimit: writeRateLimit },
    },
    async (request) => {
      const body = z
        .object({
          target: targetSchema,
          versionLabel: z.string().trim().max(80).optional(),
          notes: z.string().trim().max(1000).optional(),
        })
        .parse(request.body);
      const dispatch = await dispatchGitHubWorkflow(body);
      const release = await fastify.prisma.releaseRequest.create({
        data: {
          target: body.target,
          versionLabel: body.versionLabel,
          notes: body.notes,
          status: dispatch.status,
          provider: dispatch.provider,
          externalId: dispatch.externalId,
          errorMessage: dispatch.errorMessage,
          requestedById: request.authUser!.sub,
          dispatchedAt: dispatch.status === "DISPATCHED" ? new Date() : null,
        },
        select: releaseSelect,
      });
      await writeAuditLogSafe(fastify, {
        request,
        action: "platform.release.requested",
        entityType: "release_request",
        entityId: release.id,
        metadata: {
          target: body.target,
          status: dispatch.status,
          provider: dispatch.provider,
        },
      });
      return { release };
    },
  );

  fastify.get(
    "/operations/platform/releases",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformView),
    },
    async () => ({
      releases: await fastify.prisma.releaseRequest.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        select: releaseSelect,
      }),
    }),
  );

  fastify.post(
    "/operations/platform/releases/:id/retry",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformManage),
      config: { rateLimit: writeRateLimit },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const existing = await fastify.prisma.releaseRequest.findUnique({ where: { id: params.id } });
      if (!existing) {
        throw badRequest("Release request not found.");
      }
      const dispatch = await dispatchGitHubWorkflow({
        target: existing.target,
        versionLabel: existing.versionLabel ?? undefined,
        notes: existing.notes ?? undefined,
      });
      const release = await fastify.prisma.releaseRequest.update({
        where: { id: existing.id },
        data: {
          status: dispatch.status,
          provider: dispatch.provider,
          externalId: dispatch.externalId,
          errorMessage: dispatch.errorMessage,
          dispatchedAt: dispatch.status === "DISPATCHED" ? new Date() : null,
        },
        select: releaseSelect,
      });
      await writeAuditLogSafe(fastify, {
        request,
        action: "platform.release.retried",
        entityType: "release_request",
        entityId: release.id,
        metadata: { status: dispatch.status },
      });
      return { release };
    },
  );

  fastify.get(
    "/operations/platform/staff",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.platformView),
    },
    async () => ({
      items: await fastify.prisma.user.findMany({
        where: {
          role: {
            in: [UserRole.EMPLOYEE, UserRole.MODERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN],
          },
        },
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          status: true,
          staffProfile: {
            select: {
              employeeCode: true,
              title: true,
              department: true,
              status: true,
              permissions: true,
            },
          },
        },
        orderBy: [{ role: "asc" }, { username: "asc" }],
      }),
    }),
  );
};

export default platformRoutes;
