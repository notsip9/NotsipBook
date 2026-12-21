import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicProfileView } from "@/components/public/public-profile-view";
import { fetchPublicProfile, publicProfileUrl } from "@/lib/public-profile";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ username: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const profile = await fetchPublicProfile(username);

  if (!profile) {
    return {
      title: "Profile unavailable | NotsipBook",
      robots: { index: false, follow: false },
    };
  }

  const title = profile.headline
    ? `${profile.username} — ${profile.headline}`
    : `${profile.username} on NotsipBook`;
  const description =
    profile.bio?.trim() ||
    `${profile.username} on NotsipBook. Verified professional identity, current position, and trust record.`;
  const canonical = publicProfileUrl(profile.username);

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "NotsipBook",
      type: "profile",
      images: profile.profilePictureUrl ? [{ url: profile.profilePictureUrl, alt: profile.username }] : undefined,
    },
    twitter: {
      card: profile.profilePictureUrl ? "summary" : "summary_large_image",
      title,
      description,
      images: profile.profilePictureUrl ? [profile.profilePictureUrl] : undefined,
    },
  };
}

export default async function PublicProfilePage({ params }: PageProps) {
  const { username } = await params;
  const profile = await fetchPublicProfile(username);

  if (!profile) {
    notFound();
  }

  return <PublicProfileView profile={profile} />;
}
