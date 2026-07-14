import { MediaProcessingStatus, MediaPurpose, type PrismaClient } from "@prisma/client";
import { badRequest, forbidden } from "./errors";
import { getMediaUrlLookupVariants } from "./media-delivery";

export async function assertOwnedMediaReference(
  prisma: PrismaClient,
  input: {
    ownerId: string;
    url: string;
    label: string;
    allowedPurposes: MediaPurpose[];
    allowedMimePrefixes: string[];
    allowedMimeTypes?: string[];
  },
) {
  const variants = getMediaUrlLookupVariants(input.url);
  const media = await prisma.mediaObject.findFirst({
    where: {
      deletedAt: null,
      OR: [
        { publicUrl: { in: variants } },
        { streamingUrl: { in: variants } },
        { thumbnailUrl: { in: variants } },
      ],
    },
    select: {
      id: true,
      ownerId: true,
      purpose: true,
      mimeType: true,
      publicUrl: true,
      streamingUrl: true,
      processingStatus: true,
    },
  });

  if (!media) {
    throw badRequest(`${input.label} must use a media file uploaded through NotsipBook.`);
  }

  if (media.ownerId !== input.ownerId) {
    throw forbidden(`You can only use your own uploaded media for ${input.label}.`);
  }

  if (!input.allowedPurposes.includes(media.purpose)) {
    throw badRequest(`${input.label} was uploaded for a different purpose.`);
  }

  const normalizedMimeType = media.mimeType.toLowerCase();
  if (
    !input.allowedMimePrefixes.some((prefix) => normalizedMimeType.startsWith(prefix)) &&
    !input.allowedMimeTypes?.includes(normalizedMimeType)
  ) {
    throw badRequest(`${input.label} does not support this media type.`);
  }

  if (media.processingStatus === MediaProcessingStatus.FAILED) {
    throw badRequest(`${input.label} media could not be prepared. Please upload it again.`);
  }

  return media;
}
