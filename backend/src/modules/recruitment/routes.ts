import type { FastifyPluginAsync } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { writeAuditLogSafe } from "../../lib/audit-log";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import {
  operationsPermissions,
  userHasOperationsPermission,
} from "../../lib/operations-permissions";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import {
  APPLICATION_STATUSES,
  JOB_STATUSES,
  canTransitionApplication,
  type ApplicationStatus,
} from "../../lib/recruitment";
import { relativeOrAbsoluteUrlSchema } from "../../lib/url";

const publicApplicationRateLimit = {
  max: 5,
  timeWindow: "10 minutes",
} as const;

const recruitmentWriteRateLimit = {
  max: 60,
  timeWindow: "1 minute",
} as const;

const slugSchema = z
  .string()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase hyphenated slug.");

const jobCreateSchema = z.object({
  title: z.string().min(2).max(140),
  slug: slugSchema,
  description: z.string().min(20).max(5000),
  department: z.string().min(2).max(80),
  requiredSkills: z.array(z.string().min(1).max(80)).max(30).default([]),
  optionalSkills: z.array(z.string().min(1).max(80)).max(30).default([]),
  experienceLevel: z.string().max(80).optional(),
  workArrangement: z.string().max(80).default("remote"),
  eligibleCountries: z.array(z.string().min(1).max(80)).max(250).default([]),
  payModel: z.string().min(2).max(160),
  compensationDetails: z.string().max(2000).optional(),
  revenueSharePercentage: z.coerce.number().min(0).max(100).optional(),
  currency: z.string().min(3).max(3).optional(),
  kpiTargets: z.array(z.string().min(1).max(300)).max(30).default([]),
  employmentType: z.string().max(80).default("CONTRACT"),
  jobDuration: z.string().max(120).optional(),
  applicationRequirements: z.array(z.string().min(1).max(300)).max(30).default([]),
  applicationDeadline: z.coerce.date().optional(),
  status: z.enum(JOB_STATUSES).default("draft"),
});

const jobUpdateSchema = jobCreateSchema.partial().extend({
  status: z.enum(JOB_STATUSES).optional(),
});

const applicationCreateSchema = z.object({
  applicantName: z.string().trim().min(2).max(120),
  applicantEmail: z.string().trim().email().max(200),
  country: z.string().trim().min(2).max(80).optional(),
  skills: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  experienceSummary: z.string().trim().min(20).max(5000),
  portfolioUrl: relativeOrAbsoluteUrlSchema.optional(),
  linkedinUrl: relativeOrAbsoluteUrlSchema.optional(),
  resumeUrl: relativeOrAbsoluteUrlSchema.optional(),
  voiceNoteUrl: relativeOrAbsoluteUrlSchema.optional(),
  preferredLanguages: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
});

const applicationUpdateSchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  reviewerNotes: z.string().max(4000).optional(),
});

const applicationListQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  jobPostingId: z.string().uuid().optional(),
  search: z.string().max(120).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().optional(),
});

const paramsIdSchema = z.object({ id: z.string().uuid() });

function asStringArray(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
}

function serializeJob(job: {
  id: string;
  title: string;
  slug: string;
  description: string;
  department: string;
  requiredSkills: Prisma.JsonValue;
  optionalSkills: Prisma.JsonValue;
  experienceLevel: string | null;
  workArrangement: string;
  eligibleCountries: Prisma.JsonValue;
  payModel: string;
  compensationDetails: string | null;
  revenueSharePercentage: number | null;
  currency: string | null;
  kpiTargets: Prisma.JsonValue;
  employmentType: string;
  jobDuration: string | null;
  applicationRequirements: Prisma.JsonValue;
  applicationDeadline: Date | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: job.id,
    title: job.title,
    slug: job.slug,
    description: job.description,
    department: job.department,
    requiredSkills: asStringArray(job.requiredSkills),
    optionalSkills: asStringArray(job.optionalSkills),
    experienceLevel: job.experienceLevel,
    workArrangement: job.workArrangement,
    eligibleCountries: asStringArray(job.eligibleCountries),
    payModel: job.payModel,
    compensationDetails: job.compensationDetails,
    revenueSharePercentage: job.revenueSharePercentage,
    currency: job.currency,
    kpiTargets: asStringArray(job.kpiTargets),
    employmentType: job.employmentType,
    jobDuration: job.jobDuration,
    applicationRequirements: asStringArray(job.applicationRequirements),
    applicationDeadline: job.applicationDeadline,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function serializeApplication(application: {
  id: string;
  jobPostingId: string;
  applicantName: string;
  applicantEmail: string;
  country: string | null;
  skillsJson: Prisma.JsonValue;
  experienceSummary: string | null;
  portfolioUrl: string | null;
  linkedinUrl: string | null;
  resumeUrl: string | null;
  voiceNoteUrl: string | null;
  preferredLanguages: Prisma.JsonValue;
  status: string;
  reviewerNotes: string | null;
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  trialStartedAt: Date | null;
  hiredAt: Date | null;
  rejectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  jobPosting?: { title: string; slug: string } | null;
}) {
  return {
    id: application.id,
    jobPostingId: application.jobPostingId,
    job: application.jobPosting
      ? { title: application.jobPosting.title, slug: application.jobPosting.slug }
      : undefined,
    applicantName: application.applicantName,
    applicantEmail: application.applicantEmail,
    country: application.country,
    skills: asStringArray(application.skillsJson),
    experienceSummary: application.experienceSummary,
    portfolioUrl: application.portfolioUrl,
    linkedinUrl: application.linkedinUrl,
    resumeUrl: application.resumeUrl,
    voiceNoteUrl: application.voiceNoteUrl,
    preferredLanguages: asStringArray(application.preferredLanguages),
    status: application.status,
    reviewerNotes: application.reviewerNotes,
    reviewedByUserId: application.reviewedByUserId,
    reviewedAt: application.reviewedAt,
    trialStartedAt: application.trialStartedAt,
    hiredAt: application.hiredAt,
    rejectedAt: application.rejectedAt,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  };
}

async function assertRecruitmentPermission(
  fastify: Parameters<FastifyPluginAsync>[0],
  userId: string,
  permission: (typeof operationsPermissions)[keyof typeof operationsPermissions],
) {
  const allowed = await userHasOperationsPermission(fastify.prisma, userId, permission);
  if (!allowed) {
    throw forbidden("You do not have permission to manage recruitment.");
  }
}

const recruitmentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/careers/jobs", async (request) => {
    const query = z
      .object({
        page: z.coerce.number().int().positive().optional(),
        limit: z.coerce.number().int().positive().optional(),
        department: z.string().max(80).optional(),
      })
      .parse(request.query);

    const pagination = getPagination(query);
    const where = {
      status: "published",
      ...(query.department ? { department: query.department } : {}),
    } satisfies Prisma.JobPostingWhereInput;

    const [total, jobs] = await Promise.all([
      fastify.prisma.jobPosting.count({ where }),
      fastify.prisma.jobPosting.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: pagination.skip,
        take: pagination.limit,
      }),
    ]);

    return {
      jobs: jobs.map(serializeJob),
      pagination: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  });

  fastify.get("/careers/jobs/:slug", async (request) => {
    const params = z.object({ slug: z.string().min(2).max(80) }).parse(request.params);
    const job = await fastify.prisma.jobPosting.findFirst({
      where: { slug: params.slug, status: "published" },
    });

    if (!job) {
      throw notFound("Job posting not found.");
    }

    return { job: serializeJob(job) };
  });

  fastify.post(
    "/careers/jobs/:slug/applications",
    { config: { rateLimit: publicApplicationRateLimit } },
    async (request, reply) => {
      const params = z.object({ slug: z.string().min(2).max(80) }).parse(request.params);
      const body = applicationCreateSchema.parse(request.body);
      const job = await fastify.prisma.jobPosting.findFirst({
        where: { slug: params.slug, status: "published" },
      });

      if (!job) {
        throw notFound("Job posting not found.");
      }

      if (job.applicationDeadline && job.applicationDeadline.getTime() < Date.now()) {
        throw badRequest("Applications for this role have closed.");
      }

      const applicantEmail = body.applicantEmail.toLowerCase();
      const recentApplication = await fastify.prisma.jobApplication.findFirst({
        where: {
          jobPostingId: job.id,
          applicantEmail,
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      });

      if (recentApplication) {
        throw conflict("You have already applied for this role recently.");
      }

      const application = await fastify.prisma.jobApplication.create({
        data: {
          jobPostingId: job.id,
          applicantName: body.applicantName,
          applicantEmail,
          country: body.country,
          skillsJson: body.skills,
          experienceSummary: body.experienceSummary,
          portfolioUrl: body.portfolioUrl,
          linkedinUrl: body.linkedinUrl,
          resumeUrl: body.resumeUrl,
          voiceNoteUrl: body.voiceNoteUrl,
          preferredLanguages: body.preferredLanguages,
          status: "pending",
        },
      });

      return reply.status(201).send({
        application: {
          id: application.id,
          status: application.status,
          createdAt: application.createdAt,
        },
      });
    },
  );

  // Operations endpoints
  fastify.get(
    "/operations/recruitment/jobs",
    { preHandler: fastify.authenticate },
    async (request) => {
      await assertRecruitmentPermission(
        fastify,
        request.authUser!.sub,
        operationsPermissions.recruitmentView,
      );

      const jobs = await fastify.prisma.jobPosting.findMany({
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { applications: true } } },
      });

      return {
        jobs: jobs.map((job) => ({
          ...serializeJob(job),
          applicationCount: job._count.applications,
        })),
      };
    },
  );

  fastify.post(
    "/operations/recruitment/jobs",
    {
      preHandler: fastify.authenticate,
      config: { rateLimit: recruitmentWriteRateLimit },
    },
    async (request, reply) => {
      await assertRecruitmentPermission(
        fastify,
        request.authUser!.sub,
        operationsPermissions.recruitmentManage,
      );

      const body = jobCreateSchema.parse(request.body);
      const existing = await fastify.prisma.jobPosting.findUnique({ where: { slug: body.slug } });
      if (existing) {
        throw conflict("A job posting with that slug already exists.");
      }

      const job = await fastify.prisma.jobPosting.create({
        data: {
          title: body.title,
          slug: body.slug,
          description: body.description,
          department: body.department,
          requiredSkills: body.requiredSkills,
          optionalSkills: body.optionalSkills,
          experienceLevel: body.experienceLevel,
          workArrangement: body.workArrangement,
          eligibleCountries: body.eligibleCountries,
          payModel: body.payModel,
          compensationDetails: body.compensationDetails,
          revenueSharePercentage: body.revenueSharePercentage,
          currency: body.currency?.toUpperCase(),
          kpiTargets: body.kpiTargets,
          employmentType: body.employmentType,
          jobDuration: body.jobDuration,
          applicationRequirements: body.applicationRequirements,
          applicationDeadline: body.applicationDeadline,
          status: body.status,
          createdByUserId: request.authUser!.sub,
        },
      });

      await writeAuditLogSafe(fastify, {
        request,
        action: "recruitment.job.created",
        entityType: "job_posting",
        entityId: job.id,
        metadata: { slug: job.slug, status: job.status },
      });

      return reply.status(201).send({ job: serializeJob(job) });
    },
  );

  fastify.patch(
    "/operations/recruitment/jobs/:id",
    {
      preHandler: fastify.authenticate,
      config: { rateLimit: recruitmentWriteRateLimit },
    },
    async (request) => {
      await assertRecruitmentPermission(
        fastify,
        request.authUser!.sub,
        operationsPermissions.recruitmentManage,
      );

      const params = paramsIdSchema.parse(request.params);
      const body = jobUpdateSchema.parse(request.body);
      const existing = await fastify.prisma.jobPosting.findUnique({ where: { id: params.id } });
      if (!existing) {
        throw notFound("Job posting not found.");
      }

      if (body.slug && body.slug !== existing.slug) {
        const slugOwner = await fastify.prisma.jobPosting.findUnique({ where: { slug: body.slug } });
        if (slugOwner) {
          throw conflict("A job posting with that slug already exists.");
        }
      }

      const job = await fastify.prisma.jobPosting.update({
        where: { id: params.id },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.slug !== undefined ? { slug: body.slug } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.department !== undefined ? { department: body.department } : {}),
          ...(body.requiredSkills !== undefined ? { requiredSkills: body.requiredSkills } : {}),
          ...(body.optionalSkills !== undefined ? { optionalSkills: body.optionalSkills } : {}),
          ...(body.experienceLevel !== undefined ? { experienceLevel: body.experienceLevel } : {}),
          ...(body.workArrangement !== undefined ? { workArrangement: body.workArrangement } : {}),
          ...(body.eligibleCountries !== undefined ? { eligibleCountries: body.eligibleCountries } : {}),
          ...(body.payModel !== undefined ? { payModel: body.payModel } : {}),
          ...(body.compensationDetails !== undefined
            ? { compensationDetails: body.compensationDetails }
            : {}),
          ...(body.revenueSharePercentage !== undefined
            ? { revenueSharePercentage: body.revenueSharePercentage }
            : {}),
          ...(body.currency !== undefined ? { currency: body.currency.toUpperCase() } : {}),
          ...(body.kpiTargets !== undefined ? { kpiTargets: body.kpiTargets } : {}),
          ...(body.employmentType !== undefined ? { employmentType: body.employmentType } : {}),
          ...(body.jobDuration !== undefined ? { jobDuration: body.jobDuration } : {}),
          ...(body.applicationRequirements !== undefined
            ? { applicationRequirements: body.applicationRequirements }
            : {}),
          ...(body.applicationDeadline !== undefined
            ? { applicationDeadline: body.applicationDeadline }
            : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
        },
      });

      await writeAuditLogSafe(fastify, {
        request,
        action: "recruitment.job.updated",
        entityType: "job_posting",
        entityId: job.id,
        metadata: { slug: job.slug, status: job.status },
      });

      return { job: serializeJob(job) };
    },
  );

  fastify.get(
    "/operations/recruitment/applications",
    { preHandler: fastify.authenticate },
    async (request) => {
      await assertRecruitmentPermission(
        fastify,
        request.authUser!.sub,
        operationsPermissions.recruitmentView,
      );

      const query = applicationListQuerySchema.parse(request.query);
      const pagination = getPagination(query);
      const where: Prisma.JobApplicationWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.jobPostingId ? { jobPostingId: query.jobPostingId } : {}),
        ...(query.search
          ? {
              OR: [
                { applicantName: { contains: query.search, mode: "insensitive" } },
                { applicantEmail: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };

      const [total, applications] = await Promise.all([
        fastify.prisma.jobApplication.count({ where }),
        fastify.prisma.jobApplication.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: pagination.skip,
          take: pagination.limit,
          include: { jobPosting: { select: { title: true, slug: true } } },
        }),
      ]);

      return {
        applications: applications.map(serializeApplication),
        pagination: buildPaginationMeta(total, pagination.page, pagination.limit),
      };
    },
  );

  fastify.get(
    "/operations/recruitment/applications/:id",
    { preHandler: fastify.authenticate },
    async (request) => {
      await assertRecruitmentPermission(
        fastify,
        request.authUser!.sub,
        operationsPermissions.recruitmentView,
      );

      const params = paramsIdSchema.parse(request.params);
      const application = await fastify.prisma.jobApplication.findUnique({
        where: { id: params.id },
        include: { jobPosting: { select: { title: true, slug: true } } },
      });

      if (!application) {
        throw notFound("Application not found.");
      }

      return { application: serializeApplication(application) };
    },
  );

  fastify.patch(
    "/operations/recruitment/applications/:id",
    {
      preHandler: fastify.authenticate,
      config: { rateLimit: recruitmentWriteRateLimit },
    },
    async (request) => {
      await assertRecruitmentPermission(
        fastify,
        request.authUser!.sub,
        operationsPermissions.recruitmentManage,
      );

      const params = paramsIdSchema.parse(request.params);
      const body = applicationUpdateSchema.parse(request.body);
      const existing = await fastify.prisma.jobApplication.findUnique({
        where: { id: params.id },
      });

      if (!existing) {
        throw notFound("Application not found.");
      }

      const currentStatus = existing.status as ApplicationStatus;
      if (
        body.status &&
        body.status !== currentStatus &&
        !canTransitionApplication(currentStatus, body.status)
      ) {
        throw badRequest(
          `Cannot move an application from ${currentStatus} to ${body.status}.`,
        );
      }

      const now = new Date();
      const application = await fastify.prisma.jobApplication.update({
        where: { id: params.id },
        data: {
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.reviewerNotes !== undefined ? { reviewerNotes: body.reviewerNotes } : {}),
          ...(body.status && body.status !== currentStatus
            ? { reviewedByUserId: request.authUser!.sub, reviewedAt: now }
            : {}),
          ...(body.status === "trial" ? { trialStartedAt: now } : {}),
          ...(body.status === "hired" ? { hiredAt: now } : {}),
          ...(body.status === "rejected" ? { rejectedAt: now } : {}),
        },
        include: { jobPosting: { select: { title: true, slug: true } } },
      });

      await writeAuditLogSafe(fastify, {
        request,
        action: "recruitment.application.updated",
        entityType: "job_application",
        entityId: application.id,
        metadata: {
          from: currentStatus,
          to: application.status,
          jobPostingId: application.jobPostingId,
        },
      });

      return { application: serializeApplication(application) };
    },
  );
};

export default recruitmentRoutes;
