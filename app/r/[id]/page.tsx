import type { Metadata } from "next";
import { PublicReelView, PublicUnavailable } from "@/components/public/public-share-view";
import { fetchPublicReel, getPublicSiteOrigin, toAbsolutePublicUrl } from "@/lib/public-share";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const reel = await fetchPublicReel(id);

  if (!reel) {
    return {
      title: "Reel unavailable | NotsipBook",
      robots: { index: false, follow: false },
    };
  }

  const image = toAbsolutePublicUrl(reel.thumbnailUrl ?? reel.user.profilePictureUrl);
  const title = `Reel by @${reel.user.username} | NotsipBook`;
  const description = reel.caption.trim() || `Watch this reel from @${reel.user.username} on NotsipBook.`;
  const canonical = `${getPublicSiteOrigin()}/r/${reel.id}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "NotsipBook",
      type: "video.other",
      images: image ? [{ url: image, alt: description.slice(0, 120) }] : undefined,
      videos: [{ url: toAbsolutePublicUrl(reel.videoUrl) ?? reel.videoUrl }],
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function PublicReelPage({ params }: PageProps) {
  const { id } = await params;
  const reel = await fetchPublicReel(id);

  if (!reel) {
    return <PublicUnavailable kind="reel" />;
  }

  return <PublicReelView reel={reel} />;
}
