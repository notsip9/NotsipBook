"use client";

export type UploadPurpose = "PROFILE" | "COVER" | "POST" | "REEL" | "UPDATE" | "CHAT" | "DOCUMENT" | "OTHER";

export type UploadPolicy = {
  label: string;
  maxBytes: number;
  allowedMimePrefixes: string[];
  allowedMimeTypes?: string[];
  maxVideoDurationSeconds?: number;
};

const MB = 1024 * 1024;
const DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed",
] as const;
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
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
};
const BLOCKED_MIME_TYPES = new Set(["image/svg+xml"]);

export const UPLOAD_POLICIES: Record<UploadPurpose, UploadPolicy> = {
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
    allowedMimeTypes: [...DOCUMENT_MIME_TYPES],
  },
  DOCUMENT: {
    label: "document",
    maxBytes: 80 * MB,
    allowedMimePrefixes: ["image/"],
    allowedMimeTypes: [...DOCUMENT_MIME_TYPES],
  },
  OTHER: {
    label: "file",
    maxBytes: 80 * MB,
    allowedMimePrefixes: ["image/", "video/", "audio/"],
    allowedMimeTypes: [...DOCUMENT_MIME_TYPES],
  },
};

export const MAX_MEDIA_UPLOAD_BYTES = Math.max(...Object.values(UPLOAD_POLICIES).map((policy) => policy.maxBytes));

export function formatUploadBytes(bytes: number) {
  if (bytes >= MB) {
    return `${Math.round((bytes / MB) * 10) / 10} MB`;
  }

  const kb = 1024;
  return `${Math.max(1, Math.round(bytes / kb))} KB`;
}

export function formatUploadDuration(seconds: number) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

export function getUploadPolicy(purpose: UploadPurpose) {
  return UPLOAD_POLICIES[purpose] ?? UPLOAD_POLICIES.OTHER;
}

export function inferMimeTypeFromName(filename: string | null | undefined) {
  const extension = filename?.split(".").pop()?.trim().toLowerCase();
  return extension ? MIME_TYPES_BY_EXTENSION[extension] ?? null : null;
}

export function getEffectiveFileType(file: Pick<File, "type" | "name">) {
  const explicitType = file.type?.trim();
  if (explicitType && explicitType !== "application/octet-stream") {
    return explicitType;
  }

  return inferMimeTypeFromName(file.name) || explicitType || "application/octet-stream";
}

export function isMimeTypeAllowed(mimeType: string, policy: UploadPolicy) {
  const normalized = mimeType.toLowerCase();
  if (BLOCKED_MIME_TYPES.has(normalized)) {
    return false;
  }

  return (
    policy.allowedMimePrefixes.some((prefix) => normalized.startsWith(prefix)) ||
    Boolean(policy.allowedMimeTypes?.includes(normalized))
  );
}

export function validateUploadBasics(file: Pick<File, "size" | "type" | "name">, purpose: UploadPurpose) {
  const policy = getUploadPolicy(purpose);
  const mimeType = getEffectiveFileType(file);

  if (!isMimeTypeAllowed(mimeType, policy)) {
    throw new Error(`${policy.label} does not support this file type.`);
  }

  if (file.size > policy.maxBytes) {
    throw new Error(`${policy.label} must be ${formatUploadBytes(policy.maxBytes)} or smaller.`);
  }
}

export function validateVideoDurationForPurpose(durationSeconds: number, purpose: UploadPurpose) {
  const policy = getUploadPolicy(purpose);
  if (!policy.maxVideoDurationSeconds || durationSeconds <= policy.maxVideoDurationSeconds + 0.5) {
    return;
  }

  throw new Error(`${policy.label} videos must be ${formatUploadDuration(policy.maxVideoDurationSeconds)} or shorter.`);
}

export function describeUploadPolicy(purpose: UploadPurpose) {
  const policy = getUploadPolicy(purpose);
  const parts = [`Up to ${formatUploadBytes(policy.maxBytes)}`];

  if (policy.maxVideoDurationSeconds) {
    parts.push(`videos up to ${formatUploadDuration(policy.maxVideoDurationSeconds)}`);
  }

  return parts.join("; ");
}
