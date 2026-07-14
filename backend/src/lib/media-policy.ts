import { MediaPurpose } from "@prisma/client";
import { badRequest } from "./errors";

type UploadPolicy = {
  label: string;
  maxBytes: number;
  allowedMimePrefixes: string[];
  allowedMimeTypes?: string[];
  maxVideoDurationSeconds?: number;
};

const MB = 1024 * 1024;
const MIME_TYPES_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  "3gp": "video/3gpp",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  pdf: "application/pdf",
  txt: "text/plain",
};
const BLOCKED_MIME_TYPES = new Set(["image/svg+xml"]);

export const MEDIA_UPLOAD_POLICIES: Record<MediaPurpose, UploadPolicy> = {
  PROFILE: {
    label: "profile photo",
    maxBytes: 12 * MB,
    allowedMimePrefixes: ["image/"],
  },
  COVER: {
    label: "cover photo",
    maxBytes: 20 * MB,
    allowedMimePrefixes: ["image/"],
  },
  POST: {
    label: "post media",
    maxBytes: 180 * MB,
    maxVideoDurationSeconds: 10 * 60,
    allowedMimePrefixes: ["image/", "video/"],
  },
  REEL: {
    label: "reel",
    maxBytes: 220 * MB,
    maxVideoDurationSeconds: 3 * 60,
    allowedMimePrefixes: ["video/"],
  },
  UPDATE: {
    label: "status update",
    maxBytes: 120 * MB,
    maxVideoDurationSeconds: 60,
    allowedMimePrefixes: ["image/", "video/"],
  },
  CHAT: {
    label: "chat attachment",
    maxBytes: 120 * MB,
    maxVideoDurationSeconds: 10 * 60,
    allowedMimePrefixes: ["image/", "video/", "audio/"],
    allowedMimeTypes: ["application/pdf", "text/plain"],
  },
  DOCUMENT: {
    label: "document",
    maxBytes: 80 * MB,
    allowedMimePrefixes: ["image/"],
    allowedMimeTypes: ["application/pdf", "text/plain"],
  },
  OTHER: {
    label: "file",
    maxBytes: 80 * MB,
    allowedMimePrefixes: ["image/", "video/", "audio/"],
    allowedMimeTypes: ["application/pdf", "text/plain"],
  },
};

export const MAX_MEDIA_UPLOAD_BYTES = Math.max(...Object.values(MEDIA_UPLOAD_POLICIES).map((policy) => policy.maxBytes));

function formatBytes(bytes: number) {
  if (bytes >= MB) {
    return `${Math.round((bytes / MB) * 10) / 10} MB`;
  }

  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDuration(seconds: number) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

function isMimeTypeAllowed(mimeType: string, policy: UploadPolicy) {
  const normalized = mimeType.toLowerCase();
  if (BLOCKED_MIME_TYPES.has(normalized)) {
    return false;
  }

  return (
    policy.allowedMimePrefixes.some((prefix) => normalized.startsWith(prefix)) ||
    Boolean(policy.allowedMimeTypes?.includes(normalized))
  );
}

function inferMimeTypeFromName(filename: string | null | undefined) {
  const extension = filename?.split(".").pop()?.trim().toLowerCase();
  return extension ? MIME_TYPES_BY_EXTENSION[extension] ?? null : null;
}

export function resolveMediaContentType(contentType: string | null | undefined, filename?: string | null) {
  const normalized = contentType?.trim();
  if (normalized && normalized !== "application/octet-stream") {
    return normalized;
  }

  return inferMimeTypeFromName(filename) ?? normalized ?? "application/octet-stream";
}

export function assertMediaUploadAllowed(input: {
  purpose: MediaPurpose;
  contentType: string;
  filename?: string | null;
  sizeBytes?: number;
  durationSeconds?: number | null;
}) {
  const policy = MEDIA_UPLOAD_POLICIES[input.purpose] ?? MEDIA_UPLOAD_POLICIES.OTHER;
  const contentType = resolveMediaContentType(input.contentType, input.filename);

  if (!isMimeTypeAllowed(contentType, policy)) {
    throw badRequest(`${policy.label} does not support this file type.`);
  }

  if (typeof input.sizeBytes === "number" && input.sizeBytes > policy.maxBytes) {
    throw badRequest(`${policy.label} must be ${formatBytes(policy.maxBytes)} or smaller.`);
  }

  if (
    contentType.toLowerCase().startsWith("video/") &&
    policy.maxVideoDurationSeconds &&
    typeof input.durationSeconds === "number" &&
    input.durationSeconds > policy.maxVideoDurationSeconds + 0.5
  ) {
    throw badRequest(`${policy.label} videos must be ${formatDuration(policy.maxVideoDurationSeconds)} or shorter.`);
  }
}
