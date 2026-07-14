import { MediaProcessingStatus, ModerationStatus, type PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { env } from "./env";
import { buildPublicMediaUrl, getLocalMediaObjectPath, putMediaObject, readMediaObjectBuffer } from "./media";
import { assertMediaUploadAllowed } from "./media-policy";

const execFileAsync = promisify(execFile);
const nodeRequire = createRequire(__filename);
const FFMPEG_THREADS = "1";

type MediaProcessingTimings = Record<string, number | string | boolean | null>;

function isImageMimeType(mimeType: string) {
  return /^image\//i.test(mimeType);
}

function isVideoMimeType(mimeType: string) {
  return /^video\//i.test(mimeType);
}

function getFfmpegPath() {
  if (env.MEDIA_FFMPEG_PATH) {
    return env.MEDIA_FFMPEG_PATH;
  }

  try {
    const bundledPath = nodeRequire("ffmpeg-static") as string | null;
    if (bundledPath) {
      return bundledPath;
    }
  } catch {
    // Fall back to a system ffmpeg if one is installed.
  }

  return "ffmpeg";
}

function getMetadataObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function getExistingTimings(metadata: Record<string, unknown>) {
  return getMetadataObject(metadata.processingTimings);
}

async function readLatestMediaMetadata(prisma: PrismaClient, mediaId: string, fallback: Record<string, unknown>) {
  const latest = await prisma.mediaObject.findUnique({
    where: { id: mediaId },
    select: {
      processingMetadata: true,
    },
  });

  return {
    ...fallback,
    ...getMetadataObject(latest?.processingMetadata),
  };
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown media processing error";
}

async function createImageThumbnail(source: Buffer, media: {
  ownerId: string;
  id: string;
  objectKey: string;
}) {
  const thumbnail = await sharp(source)
    .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 76 })
    .toBuffer();

  const objectKey = `derived/${media.ownerId}/${media.id}/thumbnail.webp`;
  const upload = await putMediaObject({
    objectKey,
    contentType: "image/webp",
    body: thumbnail,
  });

  return {
    thumbnailUrl: upload.publicUrl,
    streamingUrl: null,
    metadata: {
      thumbnailGenerated: true,
      sourceObjectKey: media.objectKey,
    },
    processingStatus: MediaProcessingStatus.READY,
  };
}

function parseFfmpegDuration(output: string) {
  const match = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/i.exec(output);
  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const duration = hours * 3600 + minutes * 60 + seconds;

  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

export async function probeVideoDurationSecondsFromFile(sourcePath: string) {
  const ffmpegPath = getFfmpegPath();
  try {
    const result = await execFileAsync(ffmpegPath, ["-hide_banner", "-i", sourcePath], {
      timeout: 15_000,
    });
    return parseFfmpegDuration(`${result.stdout}\n${result.stderr}`);
  } catch (error) {
    const output =
      typeof error === "object" && error
        ? `${"stdout" in error && typeof error.stdout === "string" ? error.stdout : ""}\n${
            "stderr" in error && typeof error.stderr === "string" ? error.stderr : ""
          }`
        : "";
    return parseFfmpegDuration(output);
  }
}

export async function probeVideoDurationSeconds(source: Buffer, objectKey: string) {
  const tempDir = await mkdtemp(join(tmpdir(), "notsip-probe-"));
  const sourcePath = join(tempDir, basename(objectKey).replace(/[^\w.-]/g, "_") || "source.bin");

  try {
    await writeFile(sourcePath, source);
    return await probeVideoDurationSecondsFromFile(sourcePath);
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function materializeMediaSourceFile(objectKey: string) {
  const localPath = getLocalMediaObjectPath(objectKey);
  if (localPath) {
    return {
      sourcePath: localPath,
      sourceMode: "local-file",
      cleanup: async () => undefined,
    };
  }

  const tempDir = await mkdtemp(join(tmpdir(), "notsip-source-"));
  const sourcePath = join(tempDir, basename(objectKey).replace(/[^\w.-]/g, "_") || "source.bin");
  await writeFile(sourcePath, await readMediaObjectBuffer(objectKey));

  return {
    sourcePath,
    sourceMode: "temp-copy",
    cleanup: async () => {
      await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    },
  };
}

async function createVideoAssets(sourcePath: string, media: {
  ownerId: string;
  id: string;
  objectKey: string;
  publicUrl: string;
}, timings: MediaProcessingTimings) {
  const ffmpegPath = getFfmpegPath();
  const tempDir = await mkdtemp(join(tmpdir(), "notsip-media-"));
  const thumbnailPath = join(tempDir, "thumbnail.jpg");
  const hlsDir = join(tempDir, "hls");

  try {
    const thumbnailStartedAt = Date.now();
    await execFileAsync(ffmpegPath, [
      "-y",
      "-threads",
      FFMPEG_THREADS,
      "-i",
      sourcePath,
      "-vf",
      "thumbnail,scale=w='if(gt(iw,ih),min(960,iw),min(540,iw))':h=-2",
      "-frames:v",
      "1",
      thumbnailPath,
    ]);
    timings.thumbnailMs = Date.now() - thumbnailStartedAt;

    const thumbnailUpload = await putMediaObject({
      objectKey: `derived/${media.ownerId}/${media.id}/thumbnail.jpg`,
      contentType: "image/jpeg",
      body: await readFile(thumbnailPath),
    });

    try {
      await mkdir(hlsDir, { recursive: true });
      const hlsStartedAt = Date.now();
      await execFileAsync(ffmpegPath, [
        "-y",
        "-threads",
        FFMPEG_THREADS,
        "-i",
        sourcePath,
        "-vf",
        "scale=w='if(gt(iw,ih),min(1280,iw),min(720,iw))':h=-2",
        "-codec:v",
        "libx264",
        "-profile:v",
        "main",
        "-level",
        "4.0",
        "-pix_fmt",
        "yuv420p",
        "-codec:a",
        "aac",
        "-b:a",
        "128k",
        "-preset",
        "veryfast",
        "-crf",
        "26",
        "-maxrate",
        "1800k",
        "-bufsize",
        "3600k",
        "-movflags",
        "+faststart",
        "-hls_time",
        "2",
        "-hls_playlist_type",
        "vod",
        "-hls_segment_filename",
        join(hlsDir, "segment-%03d.ts"),
        join(hlsDir, "index.m3u8"),
      ]);
      timings.hlsMs = Date.now() - hlsStartedAt;

      const files = await readdir(hlsDir);
      timings.hlsFileCount = files.length;
      for (const file of files) {
        const body = await readFile(join(hlsDir, file));
        await putMediaObject({
          objectKey: `derived/${media.ownerId}/${media.id}/hls/${file}`,
          contentType: file.endsWith(".m3u8") ? "application/x-mpegURL" : "video/mp2t",
          body,
        });
      }

      return {
        thumbnailUrl: thumbnailUpload.publicUrl,
        streamingUrl: buildPublicMediaUrl(`derived/${media.ownerId}/${media.id}/hls/index.m3u8`),
        metadata: {
          thumbnailGenerated: true,
          transcode: "hls",
          ffmpegThreads: Number(FFMPEG_THREADS),
          sourceObjectKey: media.objectKey,
        },
        processingStatus: MediaProcessingStatus.READY,
      };
    } catch (error) {
      timings.hlsFailed = true;
      timings.hlsError = getErrorMessage(error).slice(0, 240);
      return {
        thumbnailUrl: thumbnailUpload.publicUrl,
        streamingUrl: media.publicUrl,
        metadata: {
          thumbnailGenerated: true,
          transcode: "source-only",
          ffmpegThreads: Number(FFMPEG_THREADS),
          sourceObjectKey: media.objectKey,
        },
        processingStatus: MediaProcessingStatus.SOURCE_ONLY,
      };
    }
  } catch (error) {
    timings.thumbnailFailed = true;
    timings.thumbnailError = getErrorMessage(error).slice(0, 240);
    return {
      thumbnailUrl: null,
      streamingUrl: media.publicUrl,
      metadata: {
        thumbnailGenerated: false,
        transcode: "source-only",
        ffmpegThreads: Number(FFMPEG_THREADS),
        sourceObjectKey: media.objectKey,
      },
      processingStatus: MediaProcessingStatus.SOURCE_ONLY,
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function markMediaProcessingFailed(
  prisma: PrismaClient,
  media: {
    id: string;
  },
  existingMetadata: Record<string, unknown>,
  reason: string,
  timings: MediaProcessingTimings,
) {
  const latestMetadata = await readLatestMediaMetadata(prisma, media.id, existingMetadata);
  return prisma.mediaObject.update({
    where: { id: media.id },
    data: {
      thumbnailUrl: null,
      streamingUrl: null,
      processingStatus: MediaProcessingStatus.FAILED,
      moderationStatus: ModerationStatus.REJECTED,
      processingMetadata: {
        ...latestMetadata,
        uploadPending: false,
        failureReason: reason,
        processingTimings: {
          ...getExistingTimings(latestMetadata),
          ...timings,
          failedAt: new Date().toISOString(),
        },
      } as Prisma.InputJsonValue,
      processedAt: new Date(),
    },
  });
}

export async function processMediaObject(prisma: PrismaClient, mediaId: string) {
  const processingStartedAt = Date.now();
  const media = await prisma.mediaObject.findUniqueOrThrow({
    where: { id: mediaId },
  });

  if (media.deletedAt) {
    return null;
  }

  if (
    media.processingMetadata &&
    typeof media.processingMetadata === "object" &&
    !Array.isArray(media.processingMetadata) &&
    (media.processingMetadata as Record<string, unknown>).uploadPending === true
  ) {
    return null;
  }

  const existingMetadata = getMetadataObject(media.processingMetadata);
  const timings: MediaProcessingTimings = {
    queuedDelayMs:
      typeof media.createdAt === "object" && media.createdAt instanceof Date
        ? Math.max(0, processingStartedAt - media.createdAt.getTime())
        : null,
  };

  let result:
    | {
        thumbnailUrl: string | null;
        streamingUrl: string | null;
        metadata: Record<string, unknown>;
        processingStatus: MediaProcessingStatus;
      }
    | null = null;

  if (isImageMimeType(media.mimeType)) {
    const readStartedAt = Date.now();
    const source = await readMediaObjectBuffer(media.objectKey);
    timings.sourceReadMs = Date.now() - readStartedAt;
    const thumbnailStartedAt = Date.now();
    result = await createImageThumbnail(source, media).catch(() => ({
      thumbnailUrl: null,
      streamingUrl: null,
      metadata: {
        thumbnailGenerated: false,
        sourceObjectKey: media.objectKey,
      },
      processingStatus: MediaProcessingStatus.SOURCE_ONLY,
    }));
    timings.thumbnailMs = Date.now() - thumbnailStartedAt;
  } else if (isVideoMimeType(media.mimeType)) {
    const materializeStartedAt = Date.now();
    const sourceFile = await materializeMediaSourceFile(media.objectKey);
    timings.sourceMaterializeMs = Date.now() - materializeStartedAt;
    timings.sourceMode = sourceFile.sourceMode;

    try {
      const probeStartedAt = Date.now();
      const durationSeconds =
        typeof existingMetadata.durationSeconds === "number"
          ? existingMetadata.durationSeconds
          : await probeVideoDurationSecondsFromFile(sourceFile.sourcePath).catch(() => null);
      timings.durationProbeMs = Date.now() - probeStartedAt;

      if (durationSeconds === null) {
        return markMediaProcessingFailed(
          prisma,
          media,
          existingMetadata,
          "NotsipBook could not read this video. Please choose a supported MP4, MOV, or WebM file.",
          timings,
        );
      }

      try {
        assertMediaUploadAllowed({
          purpose: media.purpose,
          contentType: media.mimeType,
          filename: media.objectKey,
          sizeBytes: media.sizeBytes,
          durationSeconds,
        });
      } catch (error) {
        return markMediaProcessingFailed(prisma, media, existingMetadata, getErrorMessage(error), timings);
      }

      result = await createVideoAssets(sourceFile.sourcePath, media, timings);
      result.metadata.durationSeconds = durationSeconds;
    } finally {
      await sourceFile.cleanup();
    }
  } else {
    result = {
      thumbnailUrl: null,
      streamingUrl: media.publicUrl,
      metadata: {
        sourceObjectKey: media.objectKey,
        transcode: "not-required",
      },
      processingStatus: MediaProcessingStatus.SOURCE_ONLY,
    };
  }

  timings.totalProcessingMs = Date.now() - processingStartedAt;
  const latestMetadata = await readLatestMediaMetadata(prisma, mediaId, existingMetadata);

  return prisma.mediaObject.update({
    where: { id: mediaId },
    data: {
      thumbnailUrl: result.thumbnailUrl,
      streamingUrl: result.streamingUrl,
      processingStatus: result.processingStatus,
      moderationStatus: ModerationStatus.APPROVED,
      processingMetadata: {
        ...latestMetadata,
        ...result.metadata,
        uploadPending: false,
        processingTimings: {
          ...getExistingTimings(latestMetadata),
          ...timings,
          completedAt: new Date().toISOString(),
        },
      } as Prisma.InputJsonValue,
      processedAt: new Date(),
    },
  });
}
