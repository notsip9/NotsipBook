"use client"

import { ApiError, apiFetch, isNetworkConnectionError } from "@/lib/api/client"
import { appendMediaAccessToken } from "@/lib/api/media-access"
import { getApiOrigin, resolveAppUrl } from "@/lib/api/runtime"
import { getVideoDuration } from "@/lib/media/editor"
import {
  getEffectiveFileType,
  getUploadPolicy,
  type UploadPurpose,
  validateUploadBasics,
  validateVideoDurationForPurpose,
} from "@/lib/media/upload-policy"

const LOCAL_MEDIA_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "notsip",
  "notsip.local",
  "app.notsip.book",
  "auth.notsip.book",
  "api.notsip.book",
])
const IMAGE_UPLOAD_RULES: Record<UploadPurpose, { maxDimension: number; quality: number }> = {
  PROFILE: { maxDimension: 960, quality: 0.78 },
  COVER: { maxDimension: 1600, quality: 0.8 },
  POST: { maxDimension: 1600, quality: 0.82 },
  REEL: { maxDimension: 1280, quality: 0.82 },
  UPDATE: { maxDimension: 1440, quality: 0.8 },
  CHAT: { maxDimension: 1440, quality: 0.78 },
  DOCUMENT: { maxDimension: 1440, quality: 0.8 },
  OTHER: { maxDimension: 1440, quality: 0.8 },
}
const LOSSLESS_IMAGE_TYPES = new Set(["image/gif", "image/svg+xml"])
const PRESIGNED_UPLOAD_MIN_BYTES = 2 * 1024 * 1024
const MEDIA_PROCESSING_WAIT_MS = 12_000
const MEDIA_PROCESSING_POLL_MS = 800
const UPLOAD_CAPABILITIES_TTL_MS = 5 * 60_000

type UploadedMedia = {
  id: string
  publicUrl: string
  streamingUrl?: string | null
  processingStatus?: "PENDING" | "READY" | "SOURCE_ONLY" | "FAILED"
}

export type MediaUploadStage =
  | "preparing"
  | "validating"
  | "requesting_upload"
  | "uploading"
  | "uploading_to_storage"
  | "finalizing"
  | "uploaded"
  | "processing"
  | "retrying_direct"
  | "ready"

type UploadCapabilities = {
  directUploads: boolean
  presignedUploads: boolean
  maxUploadBytes: number
}

type UploadMediaOptions = {
  onStage?: (stage: MediaUploadStage) => void
  waitForProcessing?: boolean
}

let cachedUploadCapabilities: { value: UploadCapabilities; expiresAt: number } | null = null
let uploadCapabilitiesPromise: Promise<UploadCapabilities | null> | null = null

function emitUploadStage(options: UploadMediaOptions | undefined, stage: MediaUploadStage) {
  options?.onStage?.(stage)
}

async function getUploadCapabilities() {
  if (cachedUploadCapabilities && cachedUploadCapabilities.expiresAt > Date.now()) {
    return cachedUploadCapabilities.value
  }

  if (!uploadCapabilitiesPromise) {
    uploadCapabilitiesPromise = apiFetch<UploadCapabilities>("/media/capabilities")
      .then((value) => {
        cachedUploadCapabilities = {
          value,
          expiresAt: Date.now() + UPLOAD_CAPABILITIES_TTL_MS,
        }
        return value
      })
      .catch(() => null)
      .finally(() => {
        uploadCapabilitiesPromise = null
      })
  }

  return uploadCapabilitiesPromise
}

function shouldPreferPresignedUpload(file: File, purpose: UploadPurpose) {
  const normalizedType = getEffectiveFileType(file).toLowerCase()

  if (file.size >= PRESIGNED_UPLOAD_MIN_BYTES) {
    return true
  }

  if (normalizedType.startsWith("video/") || normalizedType.startsWith("audio/")) {
    return true
  }

  if (purpose === "REEL" || purpose === "DOCUMENT") {
    return true
  }

  return false
}

async function validateUploadFile(file: File, purpose: UploadPurpose) {
  validateUploadBasics(file, purpose)

  const policy = getUploadPolicy(purpose)
  if (getEffectiveFileType(file).startsWith("video/") && policy.maxVideoDurationSeconds) {
    const duration = await getVideoDuration(file).catch(() => null)
    if (typeof duration === "number" && duration > 0) {
      validateVideoDurationForPurpose(duration, purpose)
    }
  }
}

function replaceFileExtension(filename: string, extension: string) {
  const baseName = filename.replace(/\.[^.]+$/, "")
  return `${baseName}${extension}`
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error("Unable to prepare the selected image."))
    }
    image.src = objectUrl
  })
}

async function optimizeImageFile(file: File, purpose: UploadPurpose) {
  const effectiveType = getEffectiveFileType(file)
  if (typeof window === "undefined" || !effectiveType.startsWith("image/") || LOSSLESS_IMAGE_TYPES.has(effectiveType.toLowerCase())) {
    return file
  }

  const rule = IMAGE_UPLOAD_RULES[purpose] ?? IMAGE_UPLOAD_RULES.OTHER
  const image = await loadImage(file).catch(() => null)
  if (!image) {
    return file
  }
  const sourceWidth = image.naturalWidth || image.width
  const sourceHeight = image.naturalHeight || image.height
  const largestSide = Math.max(sourceWidth, sourceHeight, 1)
  const scale = Math.min(1, rule.maxDimension / largestSide)
  const targetWidth = Math.max(1, Math.round(sourceWidth * scale))
  const targetHeight = Math.max(1, Math.round(sourceHeight * scale))

  if (scale === 1 && file.size <= 350_000) {
    return file
  }

  const canvas = document.createElement("canvas")
  canvas.width = targetWidth
  canvas.height = targetHeight
  const context = canvas.getContext("2d")

  if (!context) {
    return file
  }

  context.drawImage(image, 0, 0, targetWidth, targetHeight)
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", rule.quality)
  })

  if (!blob) {
    return file
  }

  if (blob.size >= file.size && scale === 1) {
    return file
  }

  return new File([blob], replaceFileExtension(file.name, ".webp"), {
    type: blob.type || "image/webp",
    lastModified: Date.now(),
  })
}

export async function prepareUploadFile(file: File, purpose: UploadPurpose) {
  const effectiveType = getEffectiveFileType(file)
  const typedFile =
    file.type || effectiveType === "application/octet-stream"
      ? file
      : new File([file], file.name, {
          type: effectiveType,
          lastModified: file.lastModified,
        })

  if (effectiveType.startsWith("image/")) {
    return optimizeImageFile(typedFile, purpose)
  }

  return typedFile
}

export function normalizeMediaUrl(publicUrl: string) {
  if (typeof window === "undefined") {
    return publicUrl
  }

  try {
    const mediaOrigin = getApiOrigin()
    const resolvedUrl = new URL(publicUrl, `${mediaOrigin}/`)
    const currentOrigin = mediaOrigin

    if (!/^https?:$/i.test(resolvedUrl.protocol)) {
      return publicUrl
    }

    if (resolvedUrl.origin === currentOrigin) {
      return resolvedUrl.toString()
    }

    const isPortableLocalMedia =
      resolvedUrl.pathname.startsWith("/storage/") &&
      LOCAL_MEDIA_HOSTS.has(resolvedUrl.hostname.toLowerCase())

    if (isPortableLocalMedia) {
      return appendMediaAccessToken(resolveAppUrl(`${resolvedUrl.pathname}${resolvedUrl.search}${resolvedUrl.hash}`))
    }

    return appendMediaAccessToken(resolvedUrl.toString())
  } catch {
    return publicUrl
  }
}

export function canonicalizeMediaUrlForStorage(url: string) {
  if (!url) {
    return url
  }

  try {
    const resolvedUrl = new URL(url, typeof window === "undefined" ? "https://notsip" : window.location.origin)
    resolvedUrl.searchParams.delete("nb_media_token")

    if (resolvedUrl.pathname.startsWith("/storage/")) {
      return `${resolvedUrl.pathname}${resolvedUrl.search}${resolvedUrl.hash}`
    }

    return resolvedUrl.toString()
  } catch {
    return url
  }
}

export function getMediaUploadStageLabel(stage: MediaUploadStage) {
  switch (stage) {
    case "preparing":
      return "Preparing media..."
    case "validating":
      return "Checking file limits..."
    case "requesting_upload":
      return "Preparing upload slot..."
    case "uploading":
      return "Uploading media..."
    case "uploading_to_storage":
      return "Uploading directly to storage..."
    case "finalizing":
      return "Finalizing upload..."
    case "uploaded":
      return "Upload saved. Optimizing in the background..."
    case "processing":
      return "Preparing streamable playback..."
    case "retrying_direct":
      return "Using the LAN upload path..."
    case "ready":
      return "Media ready."
  }
}

export async function uploadMediaFile(file: File, purpose: UploadPurpose, options: UploadMediaOptions = {}) {
  emitUploadStage(options, "preparing")
  const preparedFile = await prepareUploadFile(file, purpose)
  emitUploadStage(options, "validating")
  await validateUploadFile(preparedFile, purpose)
  const capabilities = await getUploadCapabilities()
  const canUsePresigned = capabilities?.presignedUploads ?? true

  const uploadViaApi = async () => {
    emitUploadStage(options, "uploading")
    const body = new FormData()
    body.append("purpose", purpose)
    body.append("file", preparedFile)

    const payload = await apiFetch<{ media: UploadedMedia }>("/media/upload", {
      method: "POST",
      body,
    })

    return payload.media
  }

  const uploadViaPresignedStorage = async () => {
    emitUploadStage(options, "requesting_upload")
    const presigned = await apiFetch<{
      media: UploadedMedia
      uploadUrl: string
    }>("/media/presign", {
      method: "POST",
      body: {
        filename: preparedFile.name,
        contentType: getEffectiveFileType(preparedFile),
        sizeBytes: preparedFile.size,
        purpose,
      },
    })

    emitUploadStage(options, "uploading_to_storage")
    await fetch(presigned.uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": getEffectiveFileType(preparedFile),
      },
      body: preparedFile,
    }).then((response) => {
      if (!response.ok) {
        throw new Error("Unable to upload media to storage.")
      }
    })

    emitUploadStage(options, "finalizing")
    const completed = await apiFetch<{ media: UploadedMedia }>("/media/complete", {
      method: "POST",
      body: {
        mediaId: presigned.media.id,
      },
    })

    return completed.media
  }

  const resolveBestMediaUrl = async (media: UploadedMedia) => {
    if (!getEffectiveFileType(preparedFile).startsWith("video/")) {
      emitUploadStage(options, "ready")
      return canonicalizeMediaUrlForStorage(media.publicUrl)
    }

    if (media.streamingUrl) {
      emitUploadStage(options, "ready")
      return canonicalizeMediaUrlForStorage(media.streamingUrl)
    }

    emitUploadStage(options, "uploaded")
    if (!options.waitForProcessing) {
      return canonicalizeMediaUrlForStorage(media.publicUrl)
    }

    emitUploadStage(options, "processing")
    const deadline = Date.now() + MEDIA_PROCESSING_WAIT_MS
    while (Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, MEDIA_PROCESSING_POLL_MS))
      const latest = await apiFetch<{ media: UploadedMedia }>(`/media/${media.id}`).catch(() => null)
      const nextMedia = latest?.media
      if (!nextMedia) {
        continue
      }

      if (nextMedia.streamingUrl) {
        emitUploadStage(options, "ready")
        return canonicalizeMediaUrlForStorage(nextMedia.streamingUrl)
      }

      if (nextMedia.processingStatus === "SOURCE_ONLY" || nextMedia.processingStatus === "FAILED") {
        emitUploadStage(options, "ready")
        return canonicalizeMediaUrlForStorage(nextMedia.publicUrl)
      }
    }

    emitUploadStage(options, "ready")
    return canonicalizeMediaUrlForStorage(media.publicUrl)
  }

  if (!canUsePresigned) {
    return await resolveBestMediaUrl(await uploadViaApi())
  }

  if (!shouldPreferPresignedUpload(preparedFile, purpose)) {
    try {
      return await resolveBestMediaUrl(await uploadViaApi())
    } catch (error) {
      if (error instanceof ApiError && error.status > 0 && error.status < 500) {
        throw error
      }
      if (!isNetworkConnectionError(error)) {
        throw error
      }
      // Fall through to direct-to-storage uploads when the relay path is temporarily unavailable.
    }
  }

  try {
    return await resolveBestMediaUrl(await uploadViaPresignedStorage())
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (/presigned uploads require|media storage is not configured/i.test(message)) {
      emitUploadStage(options, "retrying_direct")
      return resolveBestMediaUrl(await uploadViaApi())
    }

    throw error
  }
}
