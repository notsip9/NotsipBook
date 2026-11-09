import type { Metadata } from "next";
import { PublicPostView, PublicUnavailable } from "@/components/public/public-share-view";
import { fetchPublicPost, getPublicSiteOrigin, toAbsolutePublicUrl } from "@/lib/public-share";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const post = await fetchPublicPost(id);

  if (!post) {
    return {
      title: "Post unavailable | NotsipBook",
      robots: { index: false, follow: false },
    };
  }

  const firstMedia = post.media[0];
  const image = toAbsolutePublicUrl(firstMedia?.thumbnailUrl ?? firstMedia?.url ?? post.user.profilePictureUrl);
  const title = `@${post.user.username} on NotsipBook`;
  const description = post.caption.trim() || `View this post from @${post.user.username} on NotsipBook.`;
  const canonical = `${getPublicSiteOrigin()}/p/${post.id}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "NotsipBook",
      type: "article",
      images: image ? [{ url: image, alt: description.slice(0, 120) }] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function PublicPostPage({ params }: PageProps) {
  const { id } = await params;
  const post = await fetchPublicPost(id);

  if (!post) {
    return <PublicUnavailable kind="post" />;
  }

  return <PublicPostView post={post} />;
}
