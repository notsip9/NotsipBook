import type { FastifyPluginAsync } from "fastify";
import { MediaPurpose } from "@prisma/client";
import { z } from "zod";
import { badRequest, unauthorized } from "../../lib/errors";
import { readAccessToken } from "../../lib/cookies";
import { verifyMediaAccessToken } from "../../lib/media-access";
import { canAccessMediaObject } from "../../lib/media-authorization";
import { assertMediaUploadAllowed, MAX_MEDIA_UPLOAD_BYTES, resolveMediaContentType } from "../../lib/media-policy";
import { processMediaObject } from "../../lib/media-processing";
import { enqueueMediaProcessingJob } from "../../lib/queues";
import { isAccessSessionActive } from "../../lib/sessions";
import { verifyAccessToken } from "../../lib/security";
import {
  MEDIA_UPLOAD_CHUNK_SIZE_BYTES,
  assembleMediaUploadChunks,
  buildObjectKey,
  buildPublicMediaUrl,
  createPresignedUpload,
  canCreatePresignedUploads,
  deleteMediaObject,
  deleteMediaObjectsByPrefix,
  getMediaBucketName,
  headMediaObject,
  listMediaUploadChunks,
  removeMediaUploadChunks,
  uploadMediaStream,
  writeMediaUploadChunk,
} from "../../lib/media";
import { env } from "../../lib/env";

const presignSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(255),
  sizeBytes: z.number().int().positive().max(MAX_MEDIA_UPLOAD_BYTES),
  purpose: z.nativeEnum(MediaPurpose),
});

const deleteSchema = z.object({
  mediaId: z.string().uuid(),
});

const completeSchema = z.object({
  mediaId: z.string().uuid(),
});

const chunkedInitSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(255),
  sizeBytes: z.number().int().positive().max(MAX_MEDIA_UPLOAD_BYTES),
  purpose: z.nativeEnum(MediaPurpose),
});

const chunkedParamsSchema = z.object({
  mediaId: z.string().uuid(),
  index: z.coerce.number().int().min(0).max(100_000),
});

const chunkedMediaParamsSchema = z.object({
  mediaId: z.string().uuid(),
});

const mediaWriteRateLimit = {
  max: 30,
  timeWindow: "1 minute",
} as const;

const mediaChunkRateLimit = {
  max: 240,
  timeWindow: "1 minute",
} as const;

function readChunkedUploadMetadata(metadata: unknown) {
  const value = (metadata ?? {}) as Record<string, unknown>;
  return {
    uploadPending: value.uploadPending === true,
    uploadSource: typeof value.uploadSource === "string" ? value.uploadSource : null,
    totalChunks: typeof value.totalChunks === "number" ? value.totalChunks : 0,
    chunkSizeBytes: typeof value.chunkSizeBytes === "number" ? value.chunkSizeBytes : MEDIA_UPLOAD_CHUNK_SIZE_BYTES,
  };
}

function extractStorageObjectKey(pathname: string) {
  const bucketName = getMediaBucketName();
  const candidatePrefixes = [`/storage/${bucketName}/`, `/${bucketName}/`];

  for (const prefix of candidatePrefixes) {
    if (!pathname.startsWith(prefix)) {
      continue;
    }

    return decodeURIComponent(pathname.slice(prefix.length));
  }

  return null;
}

function extractDerivedMediaId(objectKey: string) {
  const match = /^derived\/[^/]+\/([^/]+)\//.exec(objectKey);
  return match?.[1] ?? null;
}

function isVideoContentType(contentType: string) {
  return contentType.toLowerCase().startsWith("video/");
}

const mediaRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/media/capabilities",
    {
      preHandler: fastify.authenticate,
    },
    async () => ({
      directUploads: true,
      presignedUploads: canCreatePresignedUploads(),
      maxUploadBytes: MAX_MEDIA_UPLOAD_BYTES,
    }),
  );

  fastify.get("/media/authz", async (request) => {
    const forwardedUri =
      typeof request.headers["x-forwarded-uri"] === "string"
        ? request.headers["x-forwarded-uri"]
        : typeof request.headers["x-original-uri"] === "string"
          ? request.headers["x-original-uri"]
          : null;

    if (!forwardedUri) {
      throw badRequest("Missing forwarded media URI.");
    }

    const mediaUrl = new URL(forwardedUri, env.APP_URL);
    const objectKey = extractStorageObjectKey(mediaUrl.pathname);
    if (!objectKey) {
      throw badRequest("Unsupported media path.");
    }

    let authenticatedViewerId: string | null = null;
    const mediaToken = mediaUrl.searchParams.get("nb_media_token");

    if (mediaToken) {
      const mediaClaims = verifyMediaAccessToken(mediaToken);
      if (mediaClaims && (await isAccessSessionActive(fastify.prisma, mediaClaims))) {
        authenticatedViewerId = mediaClaims.sub;
      }
    }

    if (!authenticatedViewerId) {
      const accessToken = readAccessToken(request);
      if (!accessToken) {
        throw unauthorized("Media access denied.");
      }

      try {
        const accessClaims = await verifyAccessToken(accessToken);
        if (await isAccessSessionActive(fastify.prisma, accessClaims)) {
          authenticatedViewerId = accessClaims.sub;
        }
      } catch {
        authenticatedViewerId = null;
      }
    }

    if (!authenticatedViewerId) {
      throw unauthorized("Media access denied.");
    }

    const mediaId = extractDerivedMediaId(objectKey);
    const media = await fastify.prisma.mediaObject.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { objectKey },
          ...(mediaId ? [{ id: mediaId }] : []),
        ],
      },
      select: {
        id: true,
        ownerId: true,
        purpose: true,
        publicUrl: true,
        thumbnailUrl: true,
        streamingUrl: true,
      },
    });

    if (!media || !(await canAccessMediaObject(fastify.prisma, { viewerId: authenticatedViewerId, media }))) {
      throw unauthorized("Media access denied.");
    }

    return { authorized: true };
  });

  fastify.get(
    "/media/:id",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const media = await fastify.prisma.mediaObject.findFirstOrThrow({
        where: {
          id: params.id,
          ownerId: request.authUser!.sub,
          deletedAt: null,
        },
        select: {
          id: true,
          purpose: true,
          mimeType: true,
          sizeBytes: true,
          publicUrl: true,
          thumbnailUrl: true,
          streamingUrl: true,
          processingStatus: true,
          processingMetadata: true,
          processedAt: true,
        },
      });

      return { media };
    },
  );

  fastify.post(
    "/media/upload",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: mediaWriteRateLimit,
      },
    },
    async (request) => {
      const requestStartedAt = Date.now();
      const uploadTimings: Record<string, number | string | boolean> = {
        acceptedAt: new Date(requestStartedAt).toISOString(),
      };
      const multipartStartedAt = Date.now();
      const file = await request.file();
      uploadTimings.multipartSetupMs = Date.now() - multipartStartedAt;
      if (!file) {
        throw badRequest("A file upload is required.");
      }

      const purposeField = Array.isArray(file.fields.purpose) ? file.fields.purpose[0] : file.fields.purpose;
      const purposeValue = purposeField && "value" in purposeField ? purposeField.value : undefined;
      const purpose = z.nativeEnum(MediaPurpose).parse(purposeValue);
      const contentType = resolveMediaContentType(file.mimetype, file.filename);
      assertMediaUploadAllowed({
        purpose,
        contentType,
        filename: file.filename,
      });
      const streamStartedAt = Date.now();
      const upload = await uploadMediaStream({
        ownerId: request.authUser!.sub,
        purpose,
        filename: file.filename,
        contentType,
        stream: file.file,
      });
      uploadTimings.streamPersistMs = Date.now() - streamStartedAt;
      uploadTimings.sizeBytes = upload.sizeBytes;
      try {
        assertMediaUploadAllowed({
          purpose,
          contentType,
          filename: file.filename,
          sizeBytes: upload.sizeBytes,
        });
      } catch (error) {
        await deleteMediaObject(upload.objectKey).catch(() => undefined);
        throw error;
      }

      const dbStartedAt = Date.now();
      const media = await fastify.prisma.mediaObject.create({
        data: {
          ownerId: request.authUser!.sub,
          purpose,
          bucket: getMediaBucketName(),
          objectKey: upload.objectKey,
          mimeType: contentType,
          sizeBytes: upload.sizeBytes,
          publicUrl: upload.publicUrl,
          processingMetadata: {
            uploadPending: false,
            uploadSource: "direct",
            uploadTimings,
          },
        },
      });
      uploadTimings.dbCreateMs = Date.now() - dbStartedAt;

      const enqueueStartedAt = Date.now();
      const queued = await enqueueMediaProcessingJob(media.id);
      uploadTimings.enqueueMs = Date.now() - enqueueStartedAt;
      uploadTimings.requestTotalMs = Date.now() - requestStartedAt;
      await fastify.prisma.mediaObject.update({
        where: { id: media.id },
        data: {
          processingMetadata: {
            ...(media.processingMetadata as Record<string, unknown>),
            uploadTimings,
          },
        },
      });
      if (isVideoContentType(contentType)) {
        request.log.warn(
          {
            mediaId: media.id,
            purpose,
            sizeBytes: upload.sizeBytes,
            queued,
            uploadTimings,
          },
          "Video upload persisted; optimization will continue asynchronously.",
        );
      }
      if (!queued) {
        void processMediaObject(fastify.prisma, media.id).catch((error) => {
          request.log.error({ err: error, mediaId: media.id }, "Inline media processing fallback failed.");
        });
      }

      return { media };
    },
  );

  fastify.post(
    "/media/uploads",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: mediaWriteRateLimit,
      },
    },
    async (request) => {
      const body = chunkedInitSchema.parse(request.body);
      assertMediaUploadAllowed({
        purpose: body.purpose,
        contentType: body.contentType,
        filename: body.filename,
        sizeBytes: body.sizeBytes,
      });
      const contentType = resolveMediaContentType(body.contentType, body.filename);
      const totalChunks = Math.max(1, Math.ceil(body.sizeBytes / MEDIA_UPLOAD_CHUNK_SIZE_BYTES));
      const objectKey = buildObjectKey(request.authUser!.sub, body.purpose, body.filename);
      const media = await fastify.prisma.mediaObject.create({
        data: {
          ownerId: request.authUser!.sub,
          purpose: body.purpose,
          bucket: getMediaBucketName(),
          objectKey,
          mimeType: contentType,
          sizeBytes: body.sizeBytes,
          publicUrl: buildPublicMediaUrl(objectKey),
          processingMetadata: {
            uploadPending: true,
            uploadSource: "chunked",
            expectedSizeBytes: body.sizeBytes,
            totalChunks,
            chunkSizeBytes: MEDIA_UPLOAD_CHUNK_SIZE_BYTES,
          },
        },
      });

      return {
        media,
        chunkSizeBytes: MEDIA_UPLOAD_CHUNK_SIZE_BYTES,
        totalChunks,
      };
    },
  );

  fastify.put(
    "/media/uploads/:mediaId/chunks/:index",
    {
      preHandler: fastify.authenticate,
      bodyLimit: MEDIA_UPLOAD_CHUNK_SIZE_BYTES + 64 * 1024,
      config: {
        rateLimit: mediaChunkRateLimit,
      },
    },
    async (request) => {
      const params = chunkedParamsSchema.parse(request.params);
      const media = await fastify.prisma.mediaObject.findFirstOrThrow({
        where: {
          id: params.mediaId,
          ownerId: request.authUser!.sub,
          deletedAt: null,
        },
      });
      const metadata = readChunkedUploadMetadata(media.processingMetadata);
      if (metadata.uploadSource !== "chunked" || !metadata.uploadPending) {
        throw badRequest("This upload is not accepting parts.");
      }
      if (!Number.isInteger(metadata.totalChunks) || metadata.totalChunks <= 0) {
        throw badRequest("This upload has no expected parts.");
      }
      if (params.index >= metadata.totalChunks) {
        throw badRequest("Upload part is out of range.");
      }

      const chunk = request.body;
      if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
        throw badRequest("Upload part is empty.");
      }

      const expectedBytes =
        params.index === metadata.totalChunks - 1
          ? media.sizeBytes - params.index * metadata.chunkSizeBytes
          : metadata.chunkSizeBytes;
      if (chunk.length !== expectedBytes) {
        throw badRequest("Upload part size did not match the expected size.");
      }

      await writeMediaUploadChunk(media.id, params.index, chunk);
      return {
        received: params.index,
        totalChunks: metadata.totalChunks,
      };
    },
  );

  fastify.get(
    "/media/uploads/:mediaId",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = chunkedMediaParamsSchema.parse(request.params);
      const media = await fastify.prisma.mediaObject.findFirstOrThrow({
        where: {
          id: params.mediaId,
          ownerId: request.authUser!.sub,
          deletedAt: null,
        },
      });
      const metadata = readChunkedUploadMetadata(media.processingMetadata);
      const receivedChunks =
        metadata.uploadSource === "chunked" && metadata.uploadPending
          ? await listMediaUploadChunks(media.id)
          : [];

      return {
        media,
        receivedChunks,
        totalChunks: metadata.totalChunks,
        chunkSizeBytes: metadata.chunkSizeBytes,
      };
    },
  );

  fastify.post(
    "/media/uploads/:mediaId/complete",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: mediaWriteRateLimit,
      },
    },
    async (request) => {
      const params = chunkedMediaParamsSchema.parse(request.params);
      const media = await fastify.prisma.mediaObject.findFirstOrThrow({
        where: {
          id: params.mediaId,
          ownerId: request.authUser!.sub,
          deletedAt: null,
        },
      });
      const metadata = readChunkedUploadMetadata(media.processingMetadata);
      if (metadata.uploadSource !== "chunked" || !metadata.uploadPending) {
        throw badRequest("This upload is not waiting for parts.");
      }

      const receivedChunks = await listMediaUploadChunks(media.id);
      const hasEveryChunk =
        receivedChunks.length === metadata.totalChunks &&
        receivedChunks.every((index, position) => index === position);
      if (!hasEveryChunk) {
        throw badRequest(
          `The upload is missing ${Math.max(metadata.totalChunks - receivedChunks.length, 1)} part(s). Please retry the upload.`,
        );
      }

      let uploadedObject: Awaited<ReturnType<typeof assembleMediaUploadChunks>>;
      try {
        uploadedObject = await assembleMediaUploadChunks({
          uploadId: media.id,
          ownerId: media.ownerId,
          purpose: media.purpose,
          filename: media.objectKey,
          contentType: media.mimeType,
          objectKey: media.objectKey,
          totalChunks: metadata.totalChunks,
        });
      } finally {
        await removeMediaUploadChunks(media.id).catch(() => undefined);
      }

      if (uploadedObject.sizeBytes !== media.sizeBytes) {
        await deleteMediaObject(media.objectKey).catch(() => undefined);
        await fastify.prisma.mediaObject.update({
          where: { id: media.id },
          data: {
            deletedAt: new Date(),
            processingMetadata: {
              ...(media.processingMetadata as Record<string, unknown>),
              uploadPending: false,
              uploadRejected: "size_mismatch",
              uploadedSizeBytes: uploadedObject.sizeBytes,
            },
          },
        });
        throw badRequest("The uploaded file size did not match the reserved upload.");
      }

      try {
        assertMediaUploadAllowed({
          purpose: media.purpose,
          contentType: media.mimeType,
          filename: media.objectKey,
          sizeBytes: uploadedObject.sizeBytes,
        });
      } catch (error) {
        await deleteMediaObject(media.objectKey).catch(() => undefined);
        await fastify.prisma.mediaObject.update({
          where: { id: media.id },
          data: {
            deletedAt: new Date(),
            processingMetadata: {
              ...(media.processingMetadata as Record<string, unknown>),
              uploadPending: false,
              uploadRejected: "policy_limit",
              uploadedSizeBytes: uploadedObject.sizeBytes,
            },
          },
        });
        throw error;
      }

      const completedMedia = await fastify.prisma.mediaObject.update({
        where: { id: media.id },
        data: {
          processingStatus: "PENDING",
          processingMetadata: {
            ...(media.processingMetadata as Record<string, unknown>),
            uploadPending: false,
            uploadCompletedAt: new Date().toISOString(),
            chunkedUploadCompleted: true,
          },
        },
      });

      const queued = await enqueueMediaProcessingJob(completedMedia.id);
      if (isVideoContentType(completedMedia.mimeType)) {
        request.log.warn(
          {
            mediaId: completedMedia.id,
            purpose: completedMedia.purpose,
            sizeBytes: uploadedObject.sizeBytes,
            queued,
          },
          "Chunked video upload completed; optimization will continue asynchronously.",
        );
      }
      if (!queued) {
        void processMediaObject(fastify.prisma, completedMedia.id).catch((error) => {
          request.log.error({ err: error, mediaId: completedMedia.id }, "Inline media processing fallback failed.");
        });
      }

      return { media: completedMedia };
    },
  );

  fastify.post(
    "/media/presign",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: mediaWriteRateLimit,
      },
    },
    async (request) => {
      const body = presignSchema.parse(request.body);
      assertMediaUploadAllowed({
        purpose: body.purpose,
        contentType: body.contentType,
        filename: body.filename,
        sizeBytes: body.sizeBytes,
      });
      const contentType = resolveMediaContentType(body.contentType, body.filename);
      const upload = await createPresignedUpload({
        ownerId: request.authUser!.sub,
        purpose: body.purpose,
        filename: body.filename,
        contentType,
      });

      const media = await fastify.prisma.mediaObject.create({
        data: {
          ownerId: request.authUser!.sub,
          purpose: body.purpose,
          bucket: getMediaBucketName(),
          objectKey: upload.objectKey,
          mimeType: contentType,
          sizeBytes: body.sizeBytes,
          publicUrl: upload.publicUrl,
          processingMetadata: {
            uploadPending: true,
            uploadSource: "presigned",
            expectedSizeBytes: body.sizeBytes,
          },
        },
      });

      return {
        media,
        uploadUrl: upload.uploadUrl,
      };
    },
  );

  fastify.post(
    "/media/complete",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: mediaWriteRateLimit,
      },
    },
    async (request) => {
      const requestStartedAt = Date.now();
      const completeTimings: Record<string, number | string | boolean> = {
        completedAt: new Date(requestStartedAt).toISOString(),
      };
      const body = completeSchema.parse(request.body);
      const media = await fastify.prisma.mediaObject.findFirstOrThrow({
        where: {
          id: body.mediaId,
          ownerId: request.authUser!.sub,
          deletedAt: null,
        },
      });

      const headStartedAt = Date.now();
      const uploadedObject = await headMediaObject(media.objectKey).catch(() => null);
      completeTimings.headObjectMs = Date.now() - headStartedAt;
      if (!uploadedObject) {
        throw badRequest("The reserved upload could not be found. Please upload the file and try again.");
      }

      if (uploadedObject.sizeBytes !== media.sizeBytes) {
        await deleteMediaObject(media.objectKey).catch(() => undefined);
        await fastify.prisma.mediaObject.update({
          where: { id: media.id },
          data: {
            deletedAt: new Date(),
            processingMetadata: {
              ...(media.processingMetadata as Record<string, unknown>),
              uploadPending: false,
              uploadRejected: "size_mismatch",
              uploadedSizeBytes: uploadedObject.sizeBytes,
            },
          },
        });
        throw badRequest("The uploaded file size did not match the reserved upload.");
      }
      try {
        assertMediaUploadAllowed({
          purpose: media.purpose,
          contentType: media.mimeType,
          filename: media.objectKey,
          sizeBytes: uploadedObject.sizeBytes,
        });
      } catch (error) {
        await deleteMediaObject(media.objectKey).catch(() => undefined);
        await fastify.prisma.mediaObject.update({
          where: { id: media.id },
          data: {
            deletedAt: new Date(),
            processingMetadata: {
              ...(media.processingMetadata as Record<string, unknown>),
              uploadPending: false,
              uploadRejected: "policy_limit",
              uploadedSizeBytes: uploadedObject.sizeBytes,
            },
          },
        });
        throw error;
      }

      const dbStartedAt = Date.now();
      const completedMedia = await fastify.prisma.mediaObject.update({
        where: { id: media.id },
        data: {
          processingStatus: "PENDING",
          processingMetadata: {
            ...(media.processingMetadata as Record<string, unknown>),
            uploadPending: false,
            uploadCompletedAt: new Date().toISOString(),
            completeTimings,
          },
        },
      });
      completeTimings.dbUpdateMs = Date.now() - dbStartedAt;

      const enqueueStartedAt = Date.now();
      const queued = await enqueueMediaProcessingJob(completedMedia.id);
      completeTimings.enqueueMs = Date.now() - enqueueStartedAt;
      completeTimings.requestTotalMs = Date.now() - requestStartedAt;
      await fastify.prisma.mediaObject.update({
        where: { id: completedMedia.id },
        data: {
          processingMetadata: {
            ...(completedMedia.processingMetadata as Record<string, unknown>),
            completeTimings,
          },
        },
      });
      if (isVideoContentType(completedMedia.mimeType)) {
        request.log.warn(
          {
            mediaId: completedMedia.id,
            purpose: completedMedia.purpose,
            sizeBytes: uploadedObject.sizeBytes,
            queued,
            completeTimings,
          },
          "Presigned video upload completed; optimization will continue asynchronously.",
        );
      }
      if (!queued) {
        void processMediaObject(fastify.prisma, completedMedia.id).catch((error) => {
          request.log.error({ err: error, mediaId: completedMedia.id }, "Inline media processing fallback failed.");
        });
      }
      return {
        media: completedMedia,
      };
    },
  );

  fastify.delete(
    "/media",
    {
      preHandler: fastify.authenticate,
      config: {
        rateLimit: mediaWriteRateLimit,
      },
    },
    async (request) => {
      const body = deleteSchema.parse(request.body);
      const media = await fastify.prisma.mediaObject.findFirstOrThrow({
        where: {
          id: body.mediaId,
          ownerId: request.authUser!.sub,
          deletedAt: null,
        },
      });

      await deleteMediaObject(media.objectKey);
      await deleteMediaObjectsByPrefix(`derived/${media.ownerId}/${media.id}`);
      await removeMediaUploadChunks(media.id).catch(() => undefined);
      await fastify.prisma.mediaObject.update({
        where: { id: media.id },
        data: {
          deletedAt: new Date(),
        },
      });

      return { success: true };
    },
  );
};

export default mediaRoutes;
