import type { MediaPurpose, PrismaClient } from "@prisma/client";
import { deleteMediaObject, deleteMediaObjectsByPrefix } from "./media";

export type MediaCleanupFailure = {
  mediaId: string;
  error: unknown;
};

export async function cleanupOwnedMediaReferences(
  prisma: PrismaClient,
  input: {
    ownerId: string;
    purpose: MediaPurpose;
    urls: string[];
  },
) {
  const urls = Array.from(new Set(input.urls.filter(Boolean)));
  if (urls.length === 0) {
    return {
      deletedMediaIds: [] as string[],
      failures: [] as MediaCleanupFailure[],
    };
  }

  const mediaObjects = await prisma.mediaObject.findMany({
    where: {
      ownerId: input.ownerId,
      purpose: input.purpose,
      publicUrl: {
        in: urls,
      },
      deletedAt: null,
    },
    select: {
      id: true,
      ownerId: true,
      objectKey: true,
    },
  });

  const deletedMediaIds: string[] = [];
  const failures: MediaCleanupFailure[] = [];

  for (const media of mediaObjects) {
    try {
      await deleteMediaObject(media.objectKey);
      await deleteMediaObjectsByPrefix(`derived/${media.ownerId}/${media.id}`);
      await prisma.mediaObject.update({
        where: {
          id: media.id,
        },
        data: {
          deletedAt: new Date(),
        },
      });
      deletedMediaIds.push(media.id);
    } catch (error) {
      failures.push({
        mediaId: media.id,
        error,
      });
    }
  }

  return {
    deletedMediaIds,
    failures,
  };
}
