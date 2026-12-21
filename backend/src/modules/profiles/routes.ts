/**
 * Public professional identity.
 *
 * This is the surface the whole platform rests on: before anyone sends money or
 * starts a deal, they can see what this person is verified as, where they work,
 * whether that is current, who confirmed it and when it was last reviewed.
 *
 * Design rules:
 *   - A badge is derived from an APPROVED credential with a live validity
 *     window AND (for the "active at" line) an ACTIVE employment.
 *   - Nothing stays verified by inertia: expired credentials degrade on read.
 *   - The review date and the confirming institution are always shown. A badge
 *     you cannot trace is a badge we do not display.
 */

import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { badRequest, forbidden, notFound } from "../../lib/errors";
import { operationsPermissions, userHasOperationsPermission } from "../../lib/operations-permissions";
import { formatHandle } from "../../lib/identity-trust";
import {
  CATEGORY_LABELS,
  VERIFICATION_DISCLOSURE,
  credentialIsCurrent,
  describePosition,
  identityLevel as resolveIdentityLevel,
  type IdentityLevel,
  type PublicBadge,
  type PublicPosition,
} from "../../lib/identity-presentation";

const credentialSchema = z.object({
  category: z.enum([
    "HEALTH",
    "LAW",
    "ENGINEERING",
    "EDUCATION",
    "FINANCE",
    "TRADES",
    "BUSINESS",
    "AGRICULTURE",
    "PUBLIC_SERVICE",
    "STUDENT",
    "OTHER",
  ]),
  title: z.string().min(2).max(120),
  licensingBody: z.string().max(160).optional(),
  licenceNumber: z.string().max(80).optional(),
  jurisdiction: z.string().length(2),
  issuedAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().optional(),
  evidenceUrl: z.string().url().max(500).optional(),
});

const employmentSchema = z.object({
  category: z.enum([
    "HEALTH",
    "LAW",
    "ENGINEERING",
    "EDUCATION",
    "FINANCE",
    "TRADES",
    "BUSINESS",
    "AGRICULTURE",
    "PUBLIC_SERVICE",
    "STUDENT",
    "OTHER",
  ]),
  institutionId: z.string().uuid().optional(),
  institutionName: z.string().min(2).max(160),
  roleTitle: z.string().min(2).max(120),
  department: z.string().max(120).optional(),
  countryCode: z.string().length(2),
  district: z.string().max(120).optional(),
  city: z.string().max(120).optional(),
  startedAt: z.coerce.date(),
});


const profilesRoutes: FastifyPluginAsync = async (fastify) => {
  /* ---------------------------------------------------------------------- */
  /* Submit a claim                                                         */
  /* ---------------------------------------------------------------------- */

  fastify.post("/profiles/credentials", { preHandler: fastify.authenticate }, async (request) => {
    const body = credentialSchema.parse(request.body);
    const userId = request.authUser!.sub;

    if (body.expiresAt && body.issuedAt && body.expiresAt <= body.issuedAt) {
      throw badRequest("An expiry date cannot fall before the issue date.");
    }

    const credential = await fastify.prisma.credential.create({
      data: {
        userId,
        category: body.category,
        title: body.title,
        licensingBody: body.licensingBody,
        licenceNumber: body.licenceNumber,
        jurisdiction: body.jurisdiction.toUpperCase(),
        issuedAt: body.issuedAt,
        expiresAt: body.expiresAt,
        evidenceUrl: body.evidenceUrl,
        status: "PENDING",
      },
      select: { id: true, category: true, title: true, status: true, createdAt: true },
    });

    return {
      credential,
      note: "Submitted for review. It is not shown on your profile until a reviewer confirms it against the issuing body.",
    };
  });

  fastify.post("/profiles/employments", { preHandler: fastify.authenticate }, async (request) => {
    const body = employmentSchema.parse(request.body);

    const employment = await fastify.prisma.employment.create({
      data: {
        userId: request.authUser!.sub,
        institutionId: body.institutionId,
        institutionName: body.institutionName,
        roleTitle: body.roleTitle,
        department: body.department,
        category: body.category,
        countryCode: body.countryCode.toUpperCase(),
        district: body.district,
        city: body.city,
        startedAt: body.startedAt,
        status: "PENDING",
      },
      select: { id: true, institutionName: true, roleTitle: true, status: true },
    });

    return {
      employment,
      note: "Your employer or a reviewer must confirm this before it appears as a current position.",
    };
  });

  /* ---------------------------------------------------------------------- */
  /* My own record                                                          */
  /* ---------------------------------------------------------------------- */

  fastify.get("/profiles/me/claims", { preHandler: fastify.authenticate }, async (request) => {
    const userId = request.authUser!.sub;
    const [credentials, employments] = await Promise.all([
      fastify.prisma.credential.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          category: true,
          title: true,
          licensingBody: true,
          jurisdiction: true,
          status: true,
          expiresAt: true,
          reviewedAt: true,
          reviewNote: true,
        },
      }),
      fastify.prisma.employment.findMany({
        where: { userId },
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          institutionName: true,
          roleTitle: true,
          department: true,
          status: true,
          countryCode: true,
          city: true,
          startedAt: true,
          verifiedAt: true,
        },
      }),
    ]);

    return { credentials, employments };
  });

  /* ---------------------------------------------------------------------- */
  /* Public card                                                            */
  /* ---------------------------------------------------------------------- */

  fastify.get("/profiles/:username", async (request) => {
    const params = z.object({ username: z.string().min(3).max(32) }).parse(request.params);
    const username = params.username.replace(/@notsip\.book$/i, "").toLowerCase();

    const user = await fastify.prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        bio: true,
        profilePictureUrl: true,
        coverPhotoUrl: true,
        createdAt: true,
        isOnline: true,
        lastActive: true,
        verificationStatus: true,
        verifiedAt: true,
        verifiedCredentialSummary: true,
        trustScore: { select: { score: true, tier: true } },
        credentials: {
          where: { status: "APPROVED" },
          orderBy: { reviewedAt: "desc" },
          select: {
            id: true,
            category: true,
            title: true,
            licensingBody: true,
            jurisdiction: true,
            expiresAt: true,
            reviewedAt: true,
          },
        },
        employments: {
          where: { status: { in: ["ACTIVE", "ON_LEAVE"] } },
          orderBy: { startedAt: "desc" },
          select: {
            id: true,
            institutionName: true,
            roleTitle: true,
            department: true,
            status: true,
            countryCode: true,
            district: true,
            city: true,
            startedAt: true,
            verifiedAt: true,
          },
        },
      },
    });

    if (!user) {
      throw notFound("No such profile.");
    }

    const now = Date.now();
    const expiredIds: string[] = [];

    const badges: PublicBadge[] = user.credentials.map((credential) => {
      const current = credentialIsCurrent(credential, now);
      if (!current) {
        expiredIds.push(credential.id);
      }
      return {
        category: credential.category,
        categoryLabel: CATEGORY_LABELS[credential.category] ?? "professional",
        title: credential.title,
        issuer: credential.licensingBody,
        jurisdiction: credential.jurisdiction,
        status: current ? "CURRENT" : "EXPIRED",
        reviewedAt: credential.reviewedAt?.toISOString() ?? null,
        expiresAt: credential.expiresAt?.toISOString() ?? null,
      };
    });

    // Lazy degradation: an expired credential stops advertising itself the
    // moment anyone looks, without needing a nightly job to be right.
    if (expiredIds.length > 0) {
      await fastify.prisma.credential.updateMany({
        where: { id: { in: expiredIds }, status: "APPROVED" },
        data: { status: "EXPIRED" },
      });
    }

    const positions: PublicPosition[] = user.employments.map((employment) => ({
      institution: employment.institutionName,
      role: employment.roleTitle,
      department: employment.department,
      status: employment.status,
      location: [employment.city, employment.district, employment.countryCode].filter(Boolean).join(", ") || null,
      confirmedAt: employment.verifiedAt?.toISOString() ?? null,
    }));

    const identityLevel: IdentityLevel = resolveIdentityLevel({
      currentCredentialCount: badges.filter((badge) => badge.status === "CURRENT").length,
      confirmedActivePositionCount: positions.filter(
        (position) => position.status === "ACTIVE" && position.confirmedAt,
      ).length,
      legacyApproved: user.verificationStatus === "APPROVED",
    });

    return {
      profile: {
        username: user.username,
        handle: formatHandle(user.username),
        bio: user.bio,
        profilePictureUrl: user.profilePictureUrl,
        coverPhotoUrl: user.coverPhotoUrl,
        memberSince: user.createdAt.toISOString(),
        online: user.isOnline,
        lastActive: user.lastActive?.toISOString() ?? null,
        headline: describePosition(badges, positions),
        identityLevel,
        verifiedAs: badges,
        worksAt: positions,
        trust: user.trustScore
          ? { score: user.trustScore.score, tier: user.trustScore.tier }
          : { score: 0, tier: "NONE" },
        disclosure:
          "Verification reflects the documents and confirmations we reviewed on the dates shown. It is not a guarantee of competence or conduct.",
      },
    };
  });

  /* ---------------------------------------------------------------------- */
  /* Review                                                               */
  /* ---------------------------------------------------------------------- */

  fastify.post(
    "/profiles/credentials/:id/review",
    { preHandler: fastify.authenticate },
    async (request) => {
      const reviewerId = request.authUser!.sub;
      const allowed = await userHasOperationsPermission(
        fastify.prisma,
        reviewerId,
        operationsPermissions.verificationReview,
      );
      if (!allowed) {
        throw forbidden("Only verification reviewers can approve a credential.");
      }

      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          decision: z.enum(["APPROVED", "REJECTED", "REVOKED"]),
          note: z.string().max(500).optional(),
          publicSummary: z.string().max(200).optional(),
        })
        .parse(request.body);

      const credential = await fastify.prisma.credential.findUnique({
        where: { id: params.id },
        select: { id: true, userId: true, status: true, reviewedAt: true, category: true, title: true },
      });
      if (!credential) {
        throw notFound("Credential not found.");
      }
      if (credential.userId === reviewerId) {
        throw forbidden("You cannot review your own credential.");
      }
      if (credential.status === "APPROVED" && credential.reviewedAt) {
        throw badRequest("That credential has already been reviewed.");
      }

      const updated = await fastify.prisma.credential.update({
        where: { id: params.id },
        data: {
          status: body.decision,
          reviewerId,
          reviewedAt: new Date(),
          reviewNote: body.note,
          publicSummary: body.publicSummary,
          revokedAt: body.decision === "REVOKED" ? new Date() : null,
        },
        select: { id: true, status: true, reviewedAt: true },
      });

      return {
        credential: updated,
        // Approved work is paid in notsipbooks; the work reference is the credential id.
        earning:
          body.decision === "APPROVED"
            ? { queued: true, source: "EARN_VERIFICATION", workRef: params.id }
            : null,
      };
    },
  );

  fastify.post(
    "/profiles/employments/:id/confirm",
    { preHandler: fastify.authenticate },
    async (request) => {
      const reviewerId = request.authUser!.sub;
      const allowed = await userHasOperationsPermission(
        fastify.prisma,
        reviewerId,
        operationsPermissions.verificationReview,
      );
      if (!allowed) {
        throw forbidden("Only verification reviewers can confirm a position.");
      }

      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = z
        .object({
          decision: z.enum(["ACTIVE", "ON_LEAVE", "ENDED"]),
          confirmationRef: z.string().max(200).optional(),
        })
        .parse(request.body);

      const employment = await fastify.prisma.employment.findUnique({
        where: { id: params.id },
        select: { id: true, userId: true, status: true },
      });
      if (!employment) {
        throw notFound("Position not found.");
      }
      if (employment.userId === reviewerId) {
        throw forbidden("You cannot confirm your own position.");
      }

      const updated = await fastify.prisma.employment.update({
        where: { id: params.id },
        data: {
          status: body.decision,
          verifiedAt: new Date(),
          verifiedById: reviewerId,
          confirmationRef: body.confirmationRef,
          endedAt: body.decision === "ENDED" ? new Date() : null,
        },
        select: { id: true, status: true, verifiedAt: true },
      });

      return { employment: updated };
    },
  );
};

export default profilesRoutes;
