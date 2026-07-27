import type { PrismaClient } from "@prisma/client";
import { env } from "./env";

export type MediaDelivery = {
  mediaId: string | null;
  url: string | null;
  thumbnailUrl: string | null;
  mimeType: string | null;
};

export type MediaDeliveryResolver = (
  url: string | null | undefined,
  options?: {
    preferStreaming?: boolean;
  },
) => MediaDelivery;

function createDefaultMediaDelivery(url: string | null | undefined): MediaDelivery {
  return {
    mediaId: null,
    url: typeof url === "string" ? url : null,
    thumbnailUrl: null,
    mimeType: null,
  };
}

export function getMediaUrlLookupVariants(url: string | null | undefined) {
  if (typeof url !== "string" || url.trim().length === 0) {
    return [] as string[];
  }

  const variants = new Set<string>([url]);

  try {
    const resolved = new URL(url, env.APP_URL);
    resolved.searchParams.delete("nb_media_token");

    variants.add(resolved.toString());
    variants.add(`${resolved.pathname}${resolved.search}${resolved.hash}`);

    if (resolved.search || resolved.hash) {
      variants.add(resolved.pathname);
    }
  } catch {
    // Keep the original URL as the only lookup variant when parsing fails.
  }

  return Array.from(variants);
}

export async function createMediaDeliveryResolver(
  prisma: PrismaClient,
  urls: Array<string | null | undefined>,
): Promise<MediaDeliveryResolver> {
  const uniqueUrls = Array.from(
    new Set(
      urls.flatMap(getMediaUrlLookupVariants),
    ),
  );

  if (uniqueUrls.length === 0) {
    return (url) => createDefaultMediaDelivery(url);
  }

  const mediaObjects = await prisma.mediaObject.findMany({
    where: {
      deletedAt: null,
      OR: [
        {
          publicUrl: {
            in: uniqueUrls,
          },
        },
        {
          streamingUrl: {
            in: uniqueUrls,
          },
        },
        {
          thumbnailUrl: {
            in: uniqueUrls,
          },
        },
      ],
    },
    select: {
      id: true,
      publicUrl: true,
      thumbnailUrl: true,
      streamingUrl: true,
      mimeType: true,
    },
  });

  const mediaByUrl = new Map<string, (typeof mediaObjects)[number]>();
  for (const mediaObject of mediaObjects) {
    getMediaUrlLookupVariants(mediaObject.publicUrl).forEach((variant) => mediaByUrl.set(variant, mediaObject));
    getMediaUrlLookupVariants(mediaObject.streamingUrl).forEach((variant) => mediaByUrl.set(variant, mediaObject));
    getMediaUrlLookupVariants(mediaObject.thumbnailUrl).forEach((variant) => mediaByUrl.set(variant, mediaObject));
  }

  return (url, options = {}) => {
    if (!url) {
      return createDefaultMediaDelivery(url);
    }

    const mediaObject = getMediaUrlLookupVariants(url)
      .map((variant) => mediaByUrl.get(variant))
      .find(Boolean);
    if (!mediaObject) {
      return createDefaultMediaDelivery(url);
    }

    return {
      mediaId: mediaObject.id,
      url: options.preferStreaming && mediaObject.streamingUrl ? mediaObject.streamingUrl : mediaObject.publicUrl,
      thumbnailUrl: mediaObject.thumbnailUrl,
      mimeType: mediaObject.mimeType,
    };
  };
}
