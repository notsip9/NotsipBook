"use client"

import * as Sentry from "@sentry/nextjs"
import { ApiError, apiFetch, isNetworkConnectionError } from "@/lib/api/client"
import { resolveMediaAccessUrl } from "@/lib/api/media-access"
import { getVideoDuration } from "@/lib/media/editor"
import {
  getEffectiveFileType,
  getUploadPolicy,
  type UploadPurpose,
  validateUploadBasics,
  validateVideoDurationForPurpose,
} from "@/lib/media/upload-policy"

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
const CHUNKED_UPLOAD_THRESHOLD_BYTES = 5 * 1024 * 1024
const CHUNKED_UPLOAD_ATTEMPTS = 3
const MEDIA_PROCESSING_WAIT_MS = 12_000
const MEDIA_PROCESSING_POLL_MS = 800
const UPLOAD_CAPABILITIES_TTL_MS = 5 * 60_000

type UploadedMedia = {
  id: string
  publicUrl: string
  streamingUrl?: string | null
  processingStatus?: "PENDING" | "READY" | "SOURCE_ONLY" | "FAILED"
}

export type UploadedMediaResult = UploadedMedia & {
  url: string
}

export type MediaUploadStage =
  | "preparing"
  | "validating"
  | "requesting_upload"
  | "uploading"
  | "uploading_to_storage"
  | "uploading_chunk"
  | "finalizing"
  | "uploaded"
  | "processing"
  | "retrying_direct"
  | "retrying_upload"
  | "ready"

type UploadCapabilities = {
  directUploads: boolean
  presignedUploads: boolean
  maxUploadBytes: number
}

export type UploadMediaOptions = {
  onStage?: (stage: MediaUploadStage) => void
  waitForProcessing?: boolean
  failureMessage?: string
}

let cachedUploadCapabilities: { value: UploadCapabilities; expiresAt: number } | null = null
let uploadCapabilitiesPromise: Promise<UploadCapabilities | null> | null = null

class PresignedStorageUploadError extends Error {
  constructor(public readonly status: number) {
    super(`Presigned storage upload failed with status ${status}.`)
    this.name = "PresignedStorageUploadError"
  }
}

function emitUploadStage(options: UploadMediaOptions | undefined, stage: MediaUploadStage) {
  options?.onStage?.(stage)
}

function getDefaultUploadFailureMessage(file: File, purpose: UploadPurpose) {
  if (purpose === "CHAT" && /^voice-message-/i.test(file.name)) {
    return "Couldn't send the voice message. Tap to retry."
  }

  if (purpose === "CHAT") {
    return "Couldn't send this attachment. Tap to retry."
  }

  if (purpose === "DOCUMENT") {
    return "Couldn't upload this document. Check your connection and try again."
  }

  return "Couldn't upload this media. Check your connection and try again."
}

function reportUploadFailure(
  error: unknown,
  input: {
    stage: "direct" | "presigned" | "chunked" | "cleanup"
    purpose: UploadPurpose
    file: File
    recovered: boolean
  },
) {
  Sentry.captureException(error, {
    tags: {
      feature: "media-upload",
      upload_stage: input.stage,
      upload_purpose: input.purpose,
      recovered: String(input.recovered),
    },
    extra: {
      fileSizeBytes: input.file.size,
      mimeType: getEffectiveFileType(input.file),
    },
  })
}

function isRecoverablePresignedFailure(error: unknown) {
  if (error instanceof PresignedStorageUploadError || isNetworkConnectionError(error)) {
    return true
  }

  if (error instanceof ApiError) {
    return error.status === 0 || error.status >= 500
  }

  return false
}

function isRetryableUploadError(error: unknown) {
  if (error instanceof PresignedStorageUploadError) {
    return error.status === 408 || error.status === 429 || error.status >= 500
  }

  if (error instanceof ApiError) {
    return (
      error.status === 0 ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500
    )
  }

  return isNetworkConnectionError(error)
}

async function retryUploadTask<T>(
  task: () => Promise<T>,
  options: UploadMediaOptions,
  attempts = 3,
) {
  let lastError: unknown

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await task()
    } catch (error) {
      lastError = error
      if (attempt === attempts - 1 || !isRetryableUploadError(error)) {
        throw error
      }

      emitUploadStage(options, "retrying_upload")
      await new Promise((resolve) => {
        window.setTimeout(resolve, 700 * 2 ** attempt)
      })
    }
  }

  throw lastError
}

async function uploadViaChunkedStorage(
  file: File,
  purpose: UploadPurpose,
  options: UploadMediaOptions,
) {
  let reservedMediaId: string | null = null

  try {
    emitUploadStage(options, "requesting_upload")
    const init = await apiFetch<{
      media: UploadedMedia
      chunkSizeBytes: number
      totalChunks: number
    }>("/media/uploads", {
      method: "POST",
      body: {
        filename: file.name,
        contentType: getEffectiveFileType(file),
        sizeBytes: file.size,
        purpose,
      },
    })
    reservedMediaId = init.media.id

    const chunkSizeBytes =
      init.chunkSizeBytes > 0 ? init.chunkSizeBytes : Math.max(file.size, 1)
    const totalChunks = Math.max(1, init.totalChunks)

    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * chunkSizeBytes
      const end = Math.min(file.size, start + chunkSizeBytes)
      const chunk = file.slice(start, end)

      emitUploadStage(options, index === 0 ? "uploading_to_storage" : "uploading_chunk")
      await retryUploadTask(
        () =>
          apiFetch(`/media/uploads/${init.media.id}/chunks/${index}`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/octet-stream",
            },
            body: chunk,
          }),
        options,
        CHUNKED_UPLOAD_ATTEMPTS,
      )
    }

    emitUploadStage(options, "finalizing")
    const completed = await retryUploadTask(
      () =>
        apiFetch<{ media: UploadedMedia }>(`/media/uploads/${init.media.id}/complete`, {
          method: "POST",
        }),
      options,
      2,
    )
    reservedMediaId = null
    return completed.media
  } catch (error) {
    if (reservedMediaId) {
      await apiFetch("/media", {
        method: "DELETE",
        body: {
          mediaId: reservedMediaId,
        },
      }).catch(() => undefined)
    }

    throw error
  }
}

function normalizeFinalUploadError(
  error: unknown,
  file: File,
  purpose: UploadPurpose,
  options: UploadMediaOptions,
) {
  if (error instanceof ApiError && [400, 413, 429].includes(error.status)) {
    return error
  }

  return new Error(options.failureMessage ?? getDefaultUploadFailureMessage(file, purpose), {
    cause: error,
  })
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
  return resolveMediaAccessUrl(publicUrl)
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
      return "Getting the upload ready..."
    case "uploading":
      return "Uploading media..."
    case "uploading_to_storage":
      return "Uploading securely..."
    case "uploading_chunk":
      return "Uploading in parts..."
    case "finalizing":
      return "Finishing the upload..."
    case "uploaded":
      return "Upload saved. Preparing it for viewing..."
    case "processing":
      return "Preparing playback..."
    case "retrying_direct":
      return "Trying another upload method..."
    case "retrying_upload":
      return "Connection hiccup. Retrying..."
    case "ready":
      return "Media ready."
  }
}

export async function discardUploadedMedia(mediaId: string) {
  await apiFetch("/media", {
    method: "DELETE",
    body: {
      mediaId,
    },
  })
}

export async function uploadMediaFileWithDetails(file: File, purpose: UploadPurpose, options: UploadMediaOptions = {}) {
  emitUploadStage(options, "preparing")
  const preparedFile = await prepareUploadFile(file, purpose)
  emitUploadStage(options, "validating")
  await validateUploadFile(preparedFile, purpose)
  const capabilities = await getUploadCapabilities()
  const canUsePresigned = capabilities?.presignedUploads ?? true
  const canUseDirect = capabilities?.directUploads ?? true
  let directAttempted = false

  const uploadViaApi = async () => {
    directAttempted = true
    emitUploadStage(options, "uploading")

    return retryUploadTask(async () => {
      const body = new FormData()
      body.append("purpose", purpose)
      body.append("file", preparedFile)

      const payload = await apiFetch<{ media: UploadedMedia }>("/media/upload", {
        method: "POST",
        body,
      })

      return payload.media
    }, options, 2)
  }

  const uploadViaPresignedStorage = async () => {
    let reservedMediaId: string | null = null

    try {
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
      reservedMediaId = presigned.media.id

      emitUploadStage(options, "uploading_to_storage")
      await retryUploadTask(async () => {
        const response = await fetch(presigned.uploadUrl, {
          method: "PUT",
          headers: {
            "content-type": getEffectiveFileType(preparedFile),
          },
          body: preparedFile,
        })
        if (!response.ok) {
          throw new PresignedStorageUploadError(response.status)
        }
      }, options, 3)

      emitUploadStage(options, "finalizing")
      const completed = await apiFetch<{ media: UploadedMedia }>("/media/complete", {
        method: "POST",
        body: {
          mediaId: presigned.media.id,
        },
      })
      reservedMediaId = null

      return completed.media
    } catch (error) {
      if (reservedMediaId) {
        await apiFetch("/media", {
          method: "DELETE",
          body: {
            mediaId: reservedMediaId,
          },
        }).catch((cleanupError) => {
          reportUploadFailure(cleanupError, {
            stage: "cleanup",
            purpose,
            file: preparedFile,
            recovered: false,
          })
        })
      }

      throw error
    }
  }

  const resolveBestMediaUrl = async (media: UploadedMedia) => {
    const result = (url: string): UploadedMediaResult => ({
      ...media,
      url: canonicalizeMediaUrlForStorage(url),
    })

    if (!getEffectiveFileType(preparedFile).startsWith("video/")) {
      emitUploadStage(options, "ready")
      return result(media.publicUrl)
    }

    if (media.streamingUrl) {
      emitUploadStage(options, "ready")
      return result(media.streamingUrl)
    }

    emitUploadStage(options, "uploaded")
    if (!options.waitForProcessing) {
      return result(media.publicUrl)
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
        return result(nextMedia.streamingUrl)
      }

      if (nextMedia.processingStatus === "SOURCE_ONLY" || nextMedia.processingStatus === "FAILED") {
        emitUploadStage(options, "ready")
        return result(nextMedia.publicUrl)
      }
    }

    emitUploadStage(options, "ready")
    return result(media.publicUrl)
  }

  if (preparedFile.size > CHUNKED_UPLOAD_THRESHOLD_BYTES) {
    try {
      return await resolveBestMediaUrl(await uploadViaChunkedStorage(preparedFile, purpose, options))
    } catch (error) {
      const chunkedEndpointUnsupported =
        error instanceof ApiError && [404, 405, 501].includes(error.status)

      reportUploadFailure(error, {
        stage: "chunked",
        purpose,
        file: preparedFile,
        recovered: chunkedEndpointUnsupported,
      })

      if (!chunkedEndpointUnsupported) {
        throw normalizeFinalUploadError(error, preparedFile, purpose, options)
      }
    }
  }

  if (!canUsePresigned) {
    try {
      return await resolveBestMediaUrl(await uploadViaApi())
    } catch (error) {
      reportUploadFailure(error, {
        stage: "direct",
        purpose,
        file: preparedFile,
        recovered: false,
      })
      throw normalizeFinalUploadError(error, preparedFile, purpose, options)
    }
  }

  if (!shouldPreferPresignedUpload(preparedFile, purpose)) {
    try {
      return await resolveBestMediaUrl(await uploadViaApi())
    } catch (error) {
      if (error instanceof ApiError && error.status > 0 && error.status < 500) {
        throw error
      }
      if (!isNetworkConnectionError(error)) {
        reportUploadFailure(error, {
          stage: "direct",
          purpose,
          file: preparedFile,
          recovered: false,
        })
        throw normalizeFinalUploadError(error, preparedFile, purpose, options)
      }
      reportUploadFailure(error, {
        stage: "direct",
        purpose,
        file: preparedFile,
        recovered: true,
      })
      // Fall through to the presigned path when the backend relay is temporarily unavailable.
    }
  }

  try {
    return await resolveBestMediaUrl(await uploadViaPresignedStorage())
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    const shouldRetryDirect =
      canUseDirect &&
      !directAttempted &&
      (
        /presigned uploads require|media storage is not configured/i.test(message) ||
        isRecoverablePresignedFailure(error)
      )

    if (shouldRetryDirect) {
      reportUploadFailure(error, {
        stage: "presigned",
        purpose,
        file: preparedFile,
        recovered: true,
      })
      emitUploadStage(options, "retrying_direct")
      try {
        return await resolveBestMediaUrl(await uploadViaApi())
      } catch (directError) {
        reportUploadFailure(directError, {
          stage: "direct",
          purpose,
          file: preparedFile,
          recovered: false,
        })
        throw normalizeFinalUploadError(directError, preparedFile, purpose, options)
      }
    }

    reportUploadFailure(error, {
      stage: "presigned",
      purpose,
      file: preparedFile,
      recovered: false,
    })
    throw normalizeFinalUploadError(error, preparedFile, purpose, options)
  }
}

export async function uploadMediaFile(file: File, purpose: UploadPurpose, options: UploadMediaOptions = {}) {
  const media = await uploadMediaFileWithDetails(file, purpose, options)
  return media.url
}
