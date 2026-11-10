import {
  CreateBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetBucketCorsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  S3Client,
  S3ServiceException,
  PutObjectCommand,
  type CORSRule,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { MediaPurpose } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { PassThrough, Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getMediaUploadCorsRule } from "./cors";
import { env } from "./env";
import { badRequest, notFound } from "./errors";
import { isMissingLocalMediaFileError } from "./media-file-errors";

const useS3Storage = env.MEDIA_BACKEND === "s3";
const hasS3Config = !!(env.S3_ENDPOINT && env.S3_ACCESS_KEY && env.S3_SECRET_KEY && env.S3_BUCKET);
const mediaBucketName = env.S3_BUCKET;
const mediaPublicBaseUrl = (env.MEDIA_CDN_URL ?? env.S3_PUBLIC_URL).replace(/\/$/, "");
const localMediaRoot = resolve(process.cwd(), env.LOCAL_MEDIA_ROOT, mediaBucketName);

export const s3Client = hasS3Config
  ? new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY!,
        secretAccessKey: env.S3_SECRET_KEY!,
      },
    })
  : null;

function resolveLocalObjectPath(objectKey: string) {
  const resolvedPath = resolve(localMediaRoot, objectKey);
  const relativePath = relative(localMediaRoot, resolvedPath);
  if (relativePath.startsWith("..") || relativePath === "..") {
    throw badRequest("Invalid media object path.");
  }

  return resolvedPath;
}

export function getMediaBucketName() {
  return mediaBucketName;
}

export function getLocalMediaObjectPath(objectKey: string) {
  if (useS3Storage) {
    return null;
  }

  return resolveLocalObjectPath(objectKey);
}

export function assertMediaConfigured() {
  if (!useS3Storage) {
    return;
  }

  if (!s3Client || !env.S3_PUBLIC_URL) {
    throw badRequest("Media storage is not configured.");
  }
}

export function canCreatePresignedUploads() {
  return useS3Storage && Boolean(s3Client && env.S3_PUBLIC_URL);
}

function includesEvery(values: string[] | undefined, required: string[]) {
  const normalizedValues = new Set(values?.map((value) => value.toLowerCase()) ?? []);
  return required.every((value) => normalizedValues.has(value.toLowerCase()));
}

async function ensureMediaBucketCors() {
  if (!s3Client) {
    return;
  }

  const desiredRule = getMediaUploadCorsRule();
  let existingRules: CORSRule[] = [];

  try {
    const response = await s3Client.send(
      new GetBucketCorsCommand({
        Bucket: mediaBucketName,
      }),
    );
    existingRules = response.CORSRules ?? [];
  } catch (error) {
    if (
      !(
        error instanceof S3ServiceException &&
        ["NoSuchCORSConfiguration", "NotFound", "404"].includes(error.name)
      )
    ) {
      throw error;
    }
  }

  const uploadRuleIndex = existingRules.findIndex(
    (rule) =>
      includesEvery(rule.AllowedMethods, desiredRule.AllowedMethods) &&
      includesEvery(rule.AllowedHeaders, desiredRule.AllowedHeaders),
  );
  const uploadRule = uploadRuleIndex >= 0 ? existingRules[uploadRuleIndex] : null;
  const alreadyConfigured =
    uploadRule &&
    includesEvery(uploadRule.AllowedOrigins, desiredRule.AllowedOrigins) &&
    includesEvery(uploadRule.ExposeHeaders, desiredRule.ExposeHeaders) &&
    (uploadRule.MaxAgeSeconds ?? 0) >= desiredRule.MaxAgeSeconds;

  if (alreadyConfigured) {
    return;
  }

  const mergedUploadRule = {
    ...uploadRule,
    AllowedMethods: Array.from(
      new Set([...(uploadRule?.AllowedMethods ?? []), ...desiredRule.AllowedMethods]),
    ),
    AllowedOrigins: Array.from(
      new Set([...(uploadRule?.AllowedOrigins ?? []), ...desiredRule.AllowedOrigins]),
    ),
    AllowedHeaders: Array.from(
      new Set([...(uploadRule?.AllowedHeaders ?? []), ...desiredRule.AllowedHeaders]),
    ),
    ExposeHeaders: Array.from(
      new Set([...(uploadRule?.ExposeHeaders ?? []), ...desiredRule.ExposeHeaders]),
    ),
    MaxAgeSeconds: Math.max(
      uploadRule?.MaxAgeSeconds ?? 0,
      desiredRule.MaxAgeSeconds,
    ),
  };
  const nextRules =
    uploadRuleIndex >= 0
      ? existingRules.map((rule, index) =>
          index === uploadRuleIndex ? mergedUploadRule : rule,
        )
      : [...existingRules, mergedUploadRule];

  await s3Client.send(
    new PutBucketCorsCommand({
      Bucket: mediaBucketName,
      CORSConfiguration: {
        CORSRules: nextRules,
      },
    }),
  );
}

export async function ensureMediaBucket() {
  if (!useS3Storage) {
    await mkdir(localMediaRoot, { recursive: true });
    return true;
  }

  if (!s3Client) {
    return false;
  }

  let exists = false;

  try {
    await s3Client.send(
      new HeadBucketCommand({
        Bucket: mediaBucketName,
      }),
    );
    exists = true;
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      !["NotFound", "NoSuchBucket", "404"].includes(error.name)
    ) {
      throw error;
    }
  }

  if (!exists) {
    await s3Client.send(
      new CreateBucketCommand({
        Bucket: mediaBucketName,
      }),
    );
  }

  await ensureMediaBucketCors();
  return true;
}

export function buildObjectKey(ownerId: string, purpose: MediaPurpose, filename: string) {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "-").toLowerCase();
  return `${purpose.toLowerCase()}/${ownerId}/${randomUUID()}-${safeName}`;
}

export function buildPublicMediaUrl(objectKey: string) {
  return `${mediaPublicBaseUrl}/${objectKey}`;
}

export const MEDIA_UPLOAD_CHUNK_SIZE_BYTES = 4 * 1024 * 1024;

const CHUNK_UPLOAD_ROOT = ".uploads";

function resolveChunkUploadDirectory(uploadId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(uploadId)) {
    throw badRequest("Invalid upload identifier.");
  }

  return resolveLocalObjectPath(`${CHUNK_UPLOAD_ROOT}/${uploadId}`);
}

export async function writeMediaUploadChunk(uploadId: string, index: number, body: Buffer) {
  if (!Number.isInteger(index) || index < 0) {
    throw badRequest("Invalid upload part.");
  }

  const directory = resolveChunkUploadDirectory(uploadId);
  await mkdir(directory, { recursive: true });
  const targetPath = resolveLocalObjectPath(`${CHUNK_UPLOAD_ROOT}/${uploadId}/${index}.part`);
  const temporaryPath = `${targetPath}.tmp`;
  await writeFile(temporaryPath, body);
  await rename(temporaryPath, targetPath);
}

export async function listMediaUploadChunks(uploadId: string) {
  const directory = resolveChunkUploadDirectory(uploadId);

  try {
    const entries = await readdir(directory);
    return entries
      .filter((entry) => /^\d+\.part$/.test(entry))
      .map((entry) => Number.parseInt(entry, 10))
      .filter((index) => Number.isInteger(index))
      .sort((left, right) => left - right);
  } catch {
    return [];
  }
}

export async function removeMediaUploadChunks(uploadId: string) {
  await rm(resolveChunkUploadDirectory(uploadId), { recursive: true, force: true });
}

export async function assembleMediaUploadChunks(params: {
  uploadId: string;
  ownerId: string;
  purpose: MediaPurpose;
  filename: string;
  contentType: string;
  objectKey: string;
  totalChunks: number;
}) {
  const chunkPaths: string[] = [];

  for (let index = 0; index < params.totalChunks; index += 1) {
    const chunkPath = resolveLocalObjectPath(`${CHUNK_UPLOAD_ROOT}/${params.uploadId}/${index}.part`);
    const details = await stat(chunkPath).catch(() => null);
    if (!details || !details.isFile()) {
      throw badRequest(`Upload part ${index + 1} is missing. Please retry the upload.`);
    }
    chunkPaths.push(chunkPath);
  }

  const stream = Readable.from(
    (async function* readChunks() {
      for (const chunkPath of chunkPaths) {
        for await (const chunk of createReadStream(chunkPath)) {
          yield chunk;
        }
      }
    })(),
  );

  return uploadMediaStream({
    ownerId: params.ownerId,
    purpose: params.purpose,
    filename: params.filename,
    contentType: params.contentType,
    objectKey: params.objectKey,
    stream,
  });
}

export async function createPresignedUpload(params: {
  ownerId: string;
  purpose: MediaPurpose;
  filename: string;
  contentType: string;
}) {
  if (!canCreatePresignedUploads()) {
    throw badRequest("Presigned uploads require S3-compatible media storage.");
  }

  assertMediaConfigured();

  const objectKey = buildObjectKey(params.ownerId, params.purpose, params.filename);
  const command = new PutObjectCommand({
    Bucket: mediaBucketName,
    Key: objectKey,
    ContentType: params.contentType,
  });

  const uploadUrl = await getSignedUrl(s3Client!, command, {
    expiresIn: 60 * 10,
  });

  return {
    objectKey,
    uploadUrl,
    publicUrl: buildPublicMediaUrl(objectKey),
  };
}

export async function uploadMediaBuffer(params: {
  ownerId: string;
  purpose: MediaPurpose;
  filename: string;
  contentType: string;
  body: Buffer;
}) {
  const objectKey = buildObjectKey(params.ownerId, params.purpose, params.filename);
  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(objectKey);
    await mkdir(dirname(objectPath), { recursive: true });
    await writeFile(objectPath, params.body);
  } else {
    assertMediaConfigured();
    await s3Client!.send(
      new PutObjectCommand({
        Bucket: mediaBucketName,
        Key: objectKey,
        Body: params.body,
        ContentType: params.contentType,
      }),
    );
  }

  return {
    objectKey,
    publicUrl: buildPublicMediaUrl(objectKey),
  };
}

class ByteCountingTransform extends Transform {
  totalBytes = 0;

  override _transform(chunk: Buffer | string, encoding: BufferEncoding, callback: (error?: Error | null, data?: Buffer | string) => void) {
    this.totalBytes += Buffer.isBuffer(chunk) ? chunk.byteLength : Buffer.byteLength(chunk, encoding);
    callback(null, chunk);
  }
}

export async function uploadMediaStream(params: {
  ownerId: string;
  purpose: MediaPurpose;
  filename: string;
  contentType: string;
  stream: NodeJS.ReadableStream;
  objectKey?: string;
}) {
  const objectKey = params.objectKey ?? buildObjectKey(params.ownerId, params.purpose, params.filename);
  const byteCounter = new ByteCountingTransform();

  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(objectKey);
    await mkdir(dirname(objectPath), { recursive: true });
    await pipeline(params.stream, byteCounter, createWriteStream(objectPath));
  } else {
    assertMediaConfigured();
    const passThrough = new PassThrough();
    const upload = new Upload({
      client: s3Client!,
      params: {
        Bucket: mediaBucketName,
        Key: objectKey,
        Body: passThrough,
        ContentType: params.contentType,
      },
      queueSize: 2,
      leavePartsOnError: false,
    });

    try {
      await Promise.all([pipeline(params.stream, byteCounter, passThrough), upload.done()]);
    } catch (error) {
      await upload.abort().catch(() => undefined);
      throw error;
    }
  }

  return {
    objectKey,
    publicUrl: buildPublicMediaUrl(objectKey),
    sizeBytes: byteCounter.totalBytes,
  };
}

export async function putMediaObject(params: {
  objectKey: string;
  contentType: string;
  body: Buffer;
}) {
  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(params.objectKey);
    await mkdir(dirname(objectPath), { recursive: true });
    await writeFile(objectPath, params.body);
  } else {
    assertMediaConfigured();
    await s3Client!.send(
      new PutObjectCommand({
        Bucket: mediaBucketName,
        Key: params.objectKey,
        Body: params.body,
        ContentType: params.contentType,
      }),
    );
  }

  return {
    objectKey: params.objectKey,
    publicUrl: buildPublicMediaUrl(params.objectKey),
  };
}

export async function deleteMediaObject(objectKey: string) {
  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(objectKey);
    await rm(objectPath, { force: true });
    return;
  }

  assertMediaConfigured();
  await s3Client!.send(
    new DeleteObjectCommand({
      Bucket: mediaBucketName,
      Key: objectKey,
    }),
  );
}

export async function deleteMediaObjectsByPrefix(objectKeyPrefix: string) {
  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(objectKeyPrefix);
    await rm(objectPath, { recursive: true, force: true });
    return;
  }

  assertMediaConfigured();

  let continuationToken: string | undefined;
  do {
    const response = await s3Client!.send(
      new ListObjectsV2Command({
        Bucket: mediaBucketName,
        Prefix: objectKeyPrefix,
        ContinuationToken: continuationToken,
      }),
    );
    const objects = response.Contents?.map((entry) => entry.Key).filter((key): key is string => Boolean(key)) ?? [];

    if (objects.length > 0) {
      await s3Client!.send(
        new DeleteObjectsCommand({
          Bucket: mediaBucketName,
          Delete: {
            Objects: objects.map((key) => ({ Key: key })),
            Quiet: true,
          },
        }),
      );
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);
}

export async function headMediaObject(objectKey: string) {
  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(objectKey);
    const details = await stat(objectPath);
    return {
      sizeBytes: details.size,
    };
  }

  assertMediaConfigured();
  const response = await s3Client!.send(
    new HeadObjectCommand({
      Bucket: mediaBucketName,
      Key: objectKey,
    }),
  );

  return {
    sizeBytes: Number(response.ContentLength ?? 0),
  };
}

export async function readMediaObjectStream(objectKey: string, range?: { start: number; end: number }): Promise<NodeJS.ReadableStream> {
  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(objectKey);
    return createReadStream(objectPath, range ? { start: range.start, end: range.end } : undefined);
  }

  assertMediaConfigured();
  const response = await s3Client!.send(
    new GetObjectCommand({
      Bucket: mediaBucketName,
      Key: objectKey,
      ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
    }),
  );
  if (!response.Body) throw badRequest("Media object body was empty.");
  return response.Body as NodeJS.ReadableStream;
}

export async function readMediaObjectBuffer(objectKey: string) {
  if (!useS3Storage) {
    const objectPath = resolveLocalObjectPath(objectKey);
    try {
      return await import("node:fs/promises").then((fs) => fs.readFile(objectPath));
    } catch (error) {
      if (isMissingLocalMediaFileError(error)) {
        throw notFound("Media object not found.");
      }
      throw error;
    }
  }

  assertMediaConfigured();
  const response = await s3Client!.send(
    new GetObjectCommand({
      Bucket: mediaBucketName,
      Key: objectKey,
    }),
  );

  const body = response.Body;
  if (!body) {
    throw badRequest("Media object body was empty.");
  }

  const byteArray = await body.transformToByteArray();
  return Buffer.from(byteArray);
}
