import { cache } from "react";

export type PublicPostMedia = {
  id: string;
  url: string;
  thumbnailUrl: string | null;
  type: "IMAGE" | "VIDEO";
  position: number;
  mimeType: string | null;
};

export type PublicPost = {
  id: string;
  caption: string;
  visibility: "PUBLIC";
  shareCount: number;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  createdAt: string;
  user: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
  media: PublicPostMedia[];
};

export type PublicReel = {
  id: string;
  videoUrl: string;
  thumbnailUrl: string | null;
  mimeType: string | null;
  caption: string;
  music: string | null;
  visibility: "PUBLIC";
  views: number;
  shareCount: number;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  createdAt: string;
  user: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
};

const DEFAULT_API_ORIGIN = "https://notsipbook-api-production-ccf3a85b.up.railway.app";
const DEFAULT_SITE_ORIGIN = "https://notsipbook.vercel.app";

function trimOrigin(value: string) {
  return value.replace(/\/+$/, "");
}

export function getPublicSiteOrigin() {
  return trimOrigin(process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_ORIGIN);
}

export function toAbsolutePublicUrl(url: string | null | undefined) {
  if (!url) {
    return null;
  }

  if (/^https?:\/\//i.test(url)) {
    return url;
  }

  return `${getPublicSiteOrigin()}${url.startsWith("/") ? url : `/${url}`}`;
}

function getPublicApiOrigin() {
  return trimOrigin(process.env.API_PROXY_ORIGIN || DEFAULT_API_ORIGIN);
}

async function fetchPublicJson(path: string) {
  const response = await fetch(`${getPublicApiOrigin()}${path}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    return null;
  }

  return response.json() as Promise<unknown>;
}

const fetchPublicPostCached = cache(async (id: string): Promise<PublicPost | null> => {
  const payload = await fetchPublicJson(`/v1/public/posts/${encodeURIComponent(id)}`);
  if (!payload || typeof payload !== "object" || !("post" in payload)) {
    return null;
  }

  return (payload as { post: PublicPost }).post;
});

const fetchPublicReelCached = cache(async (id: string): Promise<PublicReel | null> => {
  const payload = await fetchPublicJson(`/v1/public/reels/${encodeURIComponent(id)}`);
  if (!payload || typeof payload !== "object" || !("reel" in payload)) {
    return null;
  }

  return (payload as { reel: PublicReel }).reel;
});

export function fetchPublicPost(id: string) {
  return fetchPublicPostCached(id);
}

export function fetchPublicReel(id: string) {
  return fetchPublicReelCached(id);
}
