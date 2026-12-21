import type { FastifyPluginAsync } from "fastify";
import {
  InstitutionType,
  MediaPurpose,
  Prisma,
  VerificationApplicantType,
  VerificationDocumentType,
  VerificationStatus,
} from "@prisma/client";
import { z } from "zod";
import { createNotification } from "../../lib/notifications";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { assertOwnedMediaReference } from "../../lib/media-reference";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { relativeOrAbsoluteUrlSchema } from "../../lib/url";
import { writeAuditLogSafe } from "../../lib/audit-log";
import { operationsPermissions } from "../../lib/operations-permissions";
import { issueEarningForWork } from "../../../../wallet-service/src/lib/nb-treasury";

const documentSchema = z.object({
  documentType: z.nativeEnum(VerificationDocumentType),
  label: z.string().min(2).max(120),
  url: relativeOrAbsoluteUrlSchema,
});

const submitApplicationSchema = z
  .object({
    applicantType: z.nativeEnum(VerificationApplicantType),
    countryCode: z.string().min(2).max(3),
    fullName: z.string().min(2).max(160),
    profession: z.string().max(120).optional(),
    licenseNumber: z.string().max(80).optional(),
    licensingAuthority: z.string().max(160).optional(),
    institutionName: z.string().max(180).optional(),
    institutionType: z.nativeEnum(InstitutionType).optional(),
    authorityName: z.string().max(160).optional(),
    websiteUrl: z.string().url().optional(),
    studentId: z.string().max(80).optional(),
    programName: z.string().max(160).optional(),
    expectedGraduationDate: z.coerce.date().optional(),
    applicantNote: z.string().max(1200).optional(),
    documents: z.array(documentSchema).min(1).max(8),
  })
  .superRefine((value, ctx) => {
    const licensedApplicantTypes = new Set<VerificationApplicantType>([
      VerificationApplicantType.CLINICIAN,
      VerificationApplicantType.HEALTH_WORKER,
    ]);
    const institutionApplicantTypes = new Set<VerificationApplicantType>([
      VerificationApplicantType.STUDENT,
      VerificationApplicantType.INSTITUTION,
      VerificationApplicantType.INSTITUTION_STAFF,
    ]);

    if (licensedApplicantTypes.has(value.applicantType) && (!value.licenseNumber?.trim() || !value.licensingAuthority?.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Clinician and health worker verification requires a license number and licensing authority.",
      });
    }

    if (institutionApplicantTypes.has(value.applicantType) && !value.institutionName?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Student and institution verification requires an institution name.",
      });
    }
  });

const reviewSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "NEEDS_MORE_INFO", "REVOKED"]),
  reviewerNote: z.string().max(1200).optional(),
  verifiedCredentialSummary: z.string().max(220).optional(),
});

const verificationSubmitRateLimit = {
  max: 6,
  timeWindow: "10 minutes",
} as const;

const verificationReviewRateLimit = {
  max: 60,
  timeWindow: "1 minute",
} as const;

const applicationSelect = {
  id: true,
  userId: true,
  applicantType: true,
  status: true,
  countryCode: true,
  fullName: true,
  profession: true,
  licenseNumber: true,
  licensingAuthority: true,
  institutionName: true,
  institutionType: true,
  studentId: true,
  programName: true,
  expectedGraduationDate: true,
  applicantNote: true,
  reviewerNote: true,
  verifiedCredentialSummary: true,
  submittedAt: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      username: true,
      email: true,
      profilePictureUrl: true,
      verificationStatus: true,
      accountType: true,
    },
  },
  institution: {
    select: {
      id: true,
      name: true,
      type: true,
      countryCode: true,
      authorityName: true,
      websiteUrl: true,
    },
  },
  reviewedBy: {
    select: {
      id: true,
      username: true,
    },
  },
  documents: {
    orderBy: {
      createdAt: "asc" as const,
    },
    select: {
      id: true,
      documentType: true,
      label: true,
      url: true,
      mediaObjectId: true,
      createdAt: true,
    },
  },
} satisfies Prisma.VerificationApplicationSelect;

function normalizeCountryCode(value: string) {
  return value.trim().toUpperCase();
}

function normalizeOptionalText(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function buildCredentialSummary(application: {
  applicantType: VerificationApplicantType;
  profession: string | null;
  licenseNumber: string | null;
  licensingAuthority: string | null;
  institutionName: string | null;
  programName: string | null;
}) {
  if (application.applicantType === VerificationApplicantType.STUDENT) {
    return [application.programName, application.institutionName].filter(Boolean).join(" at ") || "Verified medical student";
  }

  if (application.applicantType === VerificationApplicantType.INSTITUTION) {
    return application.institutionName ? `Verified institution: ${application.institutionName}` : "Verified institution";
  }

  const license = [application.licenseNumber, application.licensingAuthority].filter(Boolean).join(" - ");
  return [application.profession, license].filter(Boolean).join(" | ") || "Verified healthcare professional";
}

const verificationRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/verification/me",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const [user, applications] = await Promise.all([
        fastify.prisma.user.findUniqueOrThrow({
          where: { id: request.authUser!.sub },
          select: {
            accountType: true,
            verificationStatus: true,
            verifiedAt: true,
            verifiedCredentialSummary: true,
          },
        }),
        fastify.prisma.verificationApplication.findMany({
          where: { userId: request.authUser!.sub },
          orderBy: { submittedAt: "desc" },
          take: 5,
          select: applicationSelect,
        }),
      ]);

      return {
        status: user,
        latestApplication: applications[0] ?? null,
        applications,
      };
    },
  );

  fastify.post(
    "/verification/applications",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: verificationSubmitRateLimit,
      },
    },
    async (request) => {
      const body = submitApplicationSchema.parse(request.body);
      const userId = request.authUser!.sub;

      const existingPending = await fastify.prisma.verificationApplication.findFirst({
        where: {
          userId,
          status: VerificationStatus.PENDING,
        },
        select: {
          id: true,
        },
      });

      if (existingPending) {
        throw conflict("You already have a verification application under review.");
      }

      const documents = await Promise.all(
        body.documents.map(async (document) => {
          const media = await assertOwnedMediaReference(fastify.prisma, {
            ownerId: userId,
            url: document.url,
            label: document.label,
            allowedPurposes: [MediaPurpose.DOCUMENT],
            allowedMimePrefixes: ["image/"],
            allowedMimeTypes: ["application/pdf", "text/plain"],
          });

          return {
            documentType: document.documentType,
            label: document.label.trim(),
            url: media.publicUrl,
            mediaObjectId: media.id,
          };
        }),
      );

      const countryCode = normalizeCountryCode(body.countryCode);
      const institutionName = normalizeOptionalText(body.institutionName);
      const institutionType = body.institutionType ?? (institutionName ? InstitutionType.OTHER : undefined);
      const institution = institutionName && institutionType
        ? await fastify.prisma.institution.upsert({
            where: {
              name_countryCode_type: {
                name: institutionName,
                countryCode,
                type: institutionType,
              },
            },
            update: {
              authorityName: normalizeOptionalText(body.authorityName),
              websiteUrl: normalizeOptionalText(body.websiteUrl),
            },
            create: {
              name: institutionName,
              countryCode,
              type: institutionType,
              authorityName: normalizeOptionalText(body.authorityName),
              websiteUrl: normalizeOptionalText(body.websiteUrl),
              createdById: userId,
            },
          })
        : null;

      const application = await fastify.prisma.$transaction(async (tx) => {
        const created = await tx.verificationApplication.create({
          data: {
            userId,
            applicantType: body.applicantType,
            status: VerificationStatus.PENDING,
            countryCode,
            fullName: body.fullName.trim(),
            profession: normalizeOptionalText(body.profession),
            licenseNumber: normalizeOptionalText(body.licenseNumber),
            licensingAuthority: normalizeOptionalText(body.licensingAuthority),
            institutionId: institution?.id,
            institutionName,
            institutionType,
            studentId: normalizeOptionalText(body.studentId),
            programName: normalizeOptionalText(body.programName),
            expectedGraduationDate: body.expectedGraduationDate,
            applicantNote: normalizeOptionalText(body.applicantNote),
            documents: {
              create: documents,
            },
          },
          select: applicationSelect,
        });

        await tx.user.update({
          where: { id: userId },
          data: {
            accountType: body.applicantType,
            verificationStatus: VerificationStatus.PENDING,
            verifiedAt: null,
            verifiedById: null,
          },
        });

        return created;
      });

      const reviewers = await fastify.prisma.user.findMany({
        where: {
          role: {
            in: ["EMPLOYEE", "MODERATOR", "ADMIN", "SUPER_ADMIN"],
          },
        },
        select: { id: true },
        take: 50,
      });
      await Promise.all(
        reviewers.map((reviewer) =>
          createNotification(fastify, {
            userId: reviewer.id,
            actorId: userId,
            type: "SYSTEM",
            data: {
              kind: "verification_application_submitted",
              applicationId: application.id,
              applicantType: application.applicantType,
            },
          }),
        ),
      );
      await writeAuditLogSafe(fastify, {
        request,
        actorId: userId,
        targetUserId: userId,
        action: "verification.application.submitted",
        entityType: "verification_application",
        entityId: application.id,
        metadata: {
          applicantType: application.applicantType,
          countryCode: application.countryCode,
          documentCount: application.documents.length,
          institutionAttached: Boolean(application.institution?.id),
        },
      });

      return { application };
    },
  );

  fastify.get(
    "/verification/applications",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.verificationReview),
      config: {
        rateLimit: verificationReviewRateLimit,
      },
    },
    async (request) => {
      const query = z
        .object({
          status: z.nativeEnum(VerificationStatus).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const where: Prisma.VerificationApplicationWhereInput = query.status ? { status: query.status } : {};

      const [items, total] = await Promise.all([
        fastify.prisma.verificationApplication.findMany({
          where,
          orderBy: [{ status: "asc" }, { submittedAt: "desc" }],
          skip,
          take: limit,
          select: applicationSelect,
        }),
        fastify.prisma.verificationApplication.count({ where }),
      ]);

      return {
        items,
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.post(
    "/verification/applications/:id/review",
    {
      preHandler: fastify.authorizePermission(operationsPermissions.verificationReview),
      config: {
        rateLimit: verificationReviewRateLimit,
      },
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = reviewSchema.parse(request.body);
      const reviewerId = request.authUser!.sub;
      const existing = await fastify.prisma.verificationApplication.findUnique({
        where: { id: params.id },
        select: {
          ...applicationSelect,
          userId: true,
        },
      });

      if (!existing) {
        throw notFound("Verification application not found.");
      }

      if (existing.userId === reviewerId) {
        throw badRequest("You cannot review your own verification application.");
      }

      const nextStatus = body.status as VerificationStatus;
      const credentialSummary =
        nextStatus === VerificationStatus.APPROVED
          ? normalizeOptionalText(body.verifiedCredentialSummary) ?? buildCredentialSummary(existing)
          : normalizeOptionalText(body.verifiedCredentialSummary);

      const application = await fastify.prisma.$transaction(async (tx) => {
        const updated = await tx.verificationApplication.update({
          where: { id: params.id },
          data: {
            status: nextStatus,
            reviewerNote: normalizeOptionalText(body.reviewerNote),
            verifiedCredentialSummary: credentialSummary,
            reviewedAt: new Date(),
            reviewedById: reviewerId,
          },
          select: applicationSelect,
        });

        await tx.user.update({
          where: { id: existing.userId },
          data:
            nextStatus === VerificationStatus.APPROVED
              ? {
                  accountType: existing.applicantType,
                  verificationStatus: VerificationStatus.APPROVED,
                  verifiedAt: new Date(),
                  verifiedById: reviewerId,
                  verifiedCredentialSummary: credentialSummary,
                }
              : {
                  verificationStatus: nextStatus,
                  verifiedAt: null,
                  verifiedById: null,
                  verifiedCredentialSummary: credentialSummary,
                },
        });

        return updated;
      });

      await createNotification(fastify, {
        userId: existing.userId,
        actorId: reviewerId,
        type: "SYSTEM",
        data: {
          kind: "verification_application_reviewed",
          applicationId: application.id,
          status: application.status,
          reviewerNote: application.reviewerNote,
        },
      });

      // Approved verification is paid work, so it mints earned notsipbooks.
      // The application id is the work reference: the reward cannot be claimed
      // twice for the same review. A monetary refusal (coverage cap reached) must
      // never fail the verification itself, so the reward is best-effort here.
      if (nextStatus === VerificationStatus.APPROVED) {
        try {
          const earning = await issueEarningForWork(fastify.prisma, {
            userId: existing.userId,
            source: "EARN_VERIFICATION",
            workRef: application.id,
            metadata: { issuedBy: reviewerId, kind: "verification_approved" },
          });
          if (earning.grantedMinor > 0n) {
            await createNotification(fastify, {
              userId: existing.userId,
              actorId: reviewerId,
              type: "SYSTEM",
              data: {
                kind: "notsipbooks_earned",
                amount: earning.granted,
                reason: "EARN_VERIFICATION",
                applicationId: application.id,
              },
            });
          }
        } catch (error) {
          request.log.warn({ err: error, applicationId: application.id }, "verification reward not issued");
        }
      }
      await writeAuditLogSafe(fastify, {
        request,
        actorId: reviewerId,
        targetUserId: existing.userId,
        action: "verification.application.reviewed",
        entityType: "verification_application",
        entityId: application.id,
        metadata: {
          previousStatus: existing.status,
          nextStatus: application.status,
          applicantType: application.applicantType,
          reviewerNoteProvided: Boolean(body.reviewerNote?.trim()),
          credentialSummaryProvided: Boolean(body.verifiedCredentialSummary?.trim()),
        },
      });

      return { application };
    },
  );
};

export default verificationRoutes;
