import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { badRequest, notFound, unauthorized } from "../../lib/errors";
import { readAccessToken } from "../../lib/cookies";
import { canAccessMediaObject, canAccessMediaObjectAnonymously } from "../../lib/media-authorization";
import { verifyMediaAccessToken } from "../../lib/media-access";
import { getMediaBucketName, headMediaObject, readMediaObjectStream } from "../../lib/media";
import { isAccessSessionActive } from "../../lib/sessions";
import { verifyAccessToken } from "../../lib/security";

function extractDerivedMediaId(objectKey: string) {
  const match = /^derived\/[^/]+\/([^/]+)\//.exec(objectKey);
  return match?.[1] ?? null;
}

function decodeObjectKey(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw badRequest("Invalid media object path.");
  }
}

function inferDeliveryContentType(objectKey: string, fallback: string) {
  const extension = objectKey.split(".").pop()?.toLowerCase();
  switch (extension) {
    case "m3u8":
      return "application/vnd.apple.mpegurl";
    case "ts":
      return "video/mp2t";
    case "m4s":
      return "video/iso.segment";
    case "vtt":
      return "text/vtt; charset=utf-8";
    case "webp":
      return "image/webp";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "gif":
      return "image/gif";
    case "pdf":
      return "application/pdf";
    case "txt":
      return "text/plain; charset=utf-8";
    case "mp3":
      return "audio/mpeg";
    case "m4a":
      return "audio/mp4";
    case "wav":
      return "audio/wav";
    case "ogg":
      return "audio/ogg";
    case "mp4":
    case "m4v":
      return "video/mp4";
    case "webm":
      return "video/webm";
    default:
      return fallback || "application/octet-stream";
  }
}

export function parseRangeHeader(rangeHeader: string | undefined, size: number) {
  if (!rangeHeader) {
    return null;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) {
    return "invalid" as const;
  }

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) {
    return "invalid" as const;
  }

  if (!rawStart) {
    const suffixLength = Number(rawEnd);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return "invalid" as const;
    }
    return {
      start: Math.max(size - suffixLength, 0),
      end: size - 1,
    };
  }

  const start = Number(rawStart);
  const requestedEnd = rawEnd ? Number(rawEnd) : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(requestedEnd) ||
    start < 0 ||
    requestedEnd < start ||
    start >= size
  ) {
    return "invalid" as const;
  }

  return {
    start,
    end: Math.min(requestedEnd, size - 1),
  };
}

async function resolveAuthenticatedViewerId(request: FastifyRequest) {
  const mediaToken =
    typeof request.query === "object" && request.query && "nb_media_token" in request.query
      ? String((request.query as { nb_media_token?: unknown }).nb_media_token ?? "")
      : "";

  if (mediaToken) {
    const mediaClaims = verifyMediaAccessToken(mediaToken);
    if (mediaClaims && (await isAccessSessionActive(request.server.prisma, mediaClaims))) {
      return mediaClaims.sub;
    }
  }

  const accessToken = readAccessToken(request);
  if (!accessToken) {
    return null;
  }

  try {
    const accessClaims = await verifyAccessToken(accessToken);
    if (await isAccessSessionActive(request.server.prisma, accessClaims)) {
      return accessClaims.sub;
    }
  } catch {
    return null;
  }

  return null;
}

const storageRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/storage/:bucket/*", async (request, reply) => {
    const params = request.params as { bucket?: string; "*": string };
    const bucket = params.bucket ?? "";
    if (bucket !== getMediaBucketName()) {
      throw notFound("Media object not found.");
    }

    const objectKey = decodeObjectKey(params["*"]);
    if (!objectKey || objectKey.includes("..")) {
      throw badRequest("Invalid media object path.");
    }

    const viewerId = await resolveAuthenticatedViewerId(request);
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
        mimeType: true,
        publicUrl: true,
        thumbnailUrl: true,
        streamingUrl: true,
      },
    });

    const canAccess = media
      ? viewerId
        ? await canAccessMediaObject(fastify.prisma, { viewerId, media })
        : await canAccessMediaObjectAnonymously(fastify.prisma, { media })
      : false;
    if (!media || !canAccess) {
      throw unauthorized("Media access denied.");
    }

    let sizeBytes: number;
    try {
      ({ sizeBytes } = await headMediaObject(objectKey));
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      const name = typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
      if (code === "ENOENT" || name === "NoSuchKey" || name === "NotFound") {
        throw notFound("Media object not found.");
      }
      throw error;
    }

    const range = parseRangeHeader(
      typeof request.headers.range === "string" ? request.headers.range : undefined,
      sizeBytes,
    );
    const contentType = inferDeliveryContentType(objectKey, media.mimeType);

    reply
      .header("Accept-Ranges", "bytes")
      .header("Cache-Control", "private, max-age=60")
      .type(contentType);

    if (range === "invalid") {
      reply.header("Content-Range", `bytes */${sizeBytes}`);
      return reply.status(416).send();
    }

    if (range) {
      reply
        .header("Content-Length", String(range.end - range.start + 1))
        .header("Content-Range", `bytes ${range.start}-${range.end}/${sizeBytes}`);
      const stream = await readMediaObjectStream(objectKey, range);
      return reply.status(206).send(stream);
    }

    reply.header("Content-Length", String(sizeBytes));
    const stream = await readMediaObjectStream(objectKey);
    return reply.send(stream);
  });
};

export default storageRoutes;
