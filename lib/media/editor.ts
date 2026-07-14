export type MediaAspect = "original" | "square" | "portrait" | "landscape"

export type ImageAdjustments = {
  brightness: number
  contrast: number
  saturation: number
  sepia: number
  rotation: number
  aspect: MediaAspect
}

export const DEFAULT_IMAGE_ADJUSTMENTS: ImageAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  sepia: 0,
  rotation: 0,
  aspect: "original",
}

export function buildImageFilter(adjustments: ImageAdjustments) {
  return `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturation}%) sepia(${adjustments.sepia}%)`
}

export function hasImageAdjustments(adjustments: ImageAdjustments) {
  return (
    adjustments.brightness !== DEFAULT_IMAGE_ADJUSTMENTS.brightness ||
    adjustments.contrast !== DEFAULT_IMAGE_ADJUSTMENTS.contrast ||
    adjustments.saturation !== DEFAULT_IMAGE_ADJUSTMENTS.saturation ||
    adjustments.sepia !== DEFAULT_IMAGE_ADJUSTMENTS.sepia ||
    ((adjustments.rotation % 360) + 360) % 360 !== 0 ||
    adjustments.aspect !== DEFAULT_IMAGE_ADJUSTMENTS.aspect
  )
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("Unable to load image preview."))
    image.src = url
  })
}

function getAspectRatio(aspect: MediaAspect) {
  switch (aspect) {
    case "square":
      return 1
    case "portrait":
      return 4 / 5
    case "landscape":
      return 16 / 9
    default:
      return null
  }
}

export async function applyImageAdjustmentsToFile(file: File, adjustments: ImageAdjustments) {
  if (!file.type.startsWith("image/") || !hasImageAdjustments(adjustments)) {
    return file
  }

  const objectUrl = URL.createObjectURL(file)

  try {
    const image = await loadImage(objectUrl)
    const sourceWidth = image.naturalWidth || image.width
    const sourceHeight = image.naturalHeight || image.height
    const targetRatio = getAspectRatio(adjustments.aspect)

    let cropX = 0
    let cropY = 0
    let cropWidth = sourceWidth
    let cropHeight = sourceHeight

    if (targetRatio) {
      const sourceRatio = sourceWidth / sourceHeight

      if (sourceRatio > targetRatio) {
        cropWidth = sourceHeight * targetRatio
        cropX = (sourceWidth - cropWidth) / 2
      } else if (sourceRatio < targetRatio) {
        cropHeight = sourceWidth / targetRatio
        cropY = (sourceHeight - cropHeight) / 2
      }
    }

    const normalizedRotation = ((adjustments.rotation % 360) + 360) % 360
    const quarterTurn = normalizedRotation === 90 || normalizedRotation === 270
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(quarterTurn ? cropHeight : cropWidth)
    canvas.height = Math.round(quarterTurn ? cropWidth : cropHeight)
    const context = canvas.getContext("2d")

    if (!context) {
      throw new Error("Unable to prepare the image editor.")
    }

    context.translate(canvas.width / 2, canvas.height / 2)
    context.rotate((normalizedRotation * Math.PI) / 180)
    context.filter = buildImageFilter(adjustments)
    context.drawImage(
      image,
      cropX,
      cropY,
      cropWidth,
      cropHeight,
      -cropWidth / 2,
      -cropHeight / 2,
      cropWidth,
      cropHeight,
    )

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, file.type === "image/png" ? "image/png" : "image/jpeg", 0.92)
    })

    if (!blob) {
      throw new Error("Unable to export the edited image.")
    }

    return new File([blob], file.name, {
      type: blob.type || file.type,
      lastModified: Date.now(),
    })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function formatDuration(totalSeconds: number) {
  const safeSeconds = Number.isFinite(totalSeconds) ? Math.max(Math.round(totalSeconds), 0) : 0
  const minutes = Math.floor(safeSeconds / 60)
  const seconds = safeSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, "0")}`
}

export function getVideoDuration(file: File) {
  return new Promise<number>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const video = document.createElement("video")
    video.preload = "metadata"

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl)
    }

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0
      cleanup()
      resolve(duration)
    }

    video.onerror = () => {
      cleanup()
      reject(new Error("Unable to read the selected video."))
    }

    video.src = objectUrl
  })
}

export function generateVideoThumbnail(file: File, timeSeconds = 0) {
  return new Promise<string>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const video = document.createElement("video")
    video.preload = "metadata"
    video.muted = true
    video.playsInline = true

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl)
    }

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0
      video.currentTime = Math.min(Math.max(timeSeconds, 0), duration || 0)
    }

    video.onseeked = () => {
      const canvas = document.createElement("canvas")
      canvas.width = video.videoWidth || 1080
      canvas.height = video.videoHeight || 1920
      const context = canvas.getContext("2d")

      if (!context) {
        cleanup()
        reject(new Error("Unable to create a video thumbnail."))
        return
      }

      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      cleanup()
      resolve(canvas.toDataURL("image/jpeg", 0.9))
    }

    video.onerror = () => {
      cleanup()
      reject(new Error("Unable to create a video thumbnail."))
    }

    video.src = objectUrl
  })
}
