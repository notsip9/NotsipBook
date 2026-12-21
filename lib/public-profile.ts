import { cache } from "react";
import { getPublicSiteOrigin } from "@/lib/public-share";

export type PublicCredentialBadge = {
  category: string;
  categoryLabel: string;
  title: string;
  issuer: string | null;
  jurisdiction: string;
  status: "CURRENT" | "EXPIRED";
  reviewedAt: string | null;
  expiresAt: string | null;
};

export type PublicPosition = {
  institution: string;
  role: string;
  department: string | null;
  status: "ACTIVE" | "ON_LEAVE" | "ENDED" | "PENDING";
  location: string | null;
  confirmedAt: string | null;
};

export type PublicProfile = {
  username: string;
  handle: string;
  bio: string | null;
  profilePictureUrl: string | null;
  coverPhotoUrl: string | null;
  memberSince: string;
  online: boolean;
  lastActive: string | null;
  headline: string | null;
  identityLevel: "UNVERIFIED" | "IDENTITY_VERIFIED" | "CREDENTIAL_VERIFIED" | "EMPLOYMENT_CONFIRMED";
  verifiedAs: PublicCredentialBadge[];
  worksAt: PublicPosition[];
  trust: { score: number; tier: string };
  disclosure: string;
};

const DEFAULT_API_ORIGIN = "https://notsipbook-api-production-ccf3a85b.up.railway.app";

function trimOrigin(value: string) {
  return value.replace(/\/+$/, "");
}

function getPublicApiOrigin() {
  return trimOrigin(process.env.API_PROXY_ORIGIN || DEFAULT_API_ORIGIN);
}

function isPublicProfile(value: unknown): value is PublicProfile {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof (value as { username?: unknown }).username === "string" &&
      Array.isArray((value as { verifiedAs?: unknown }).verifiedAs),
  );
}

const fetchPublicProfileCached = cache(async (username: string): Promise<PublicProfile | null> => {
  try {
    const response = await fetch(`${getPublicApiOrigin()}/v1/profiles/${encodeURIComponent(username)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as { profile?: unknown };
    return isPublicProfile(payload.profile) ? payload.profile : null;
  } catch {
    return null;
  }
});

export function fetchPublicProfile(username: string) {
  return fetchPublicProfileCached(username);
}

export function publicProfileUrl(username: string) {
  return `${getPublicSiteOrigin()}/u/${encodeURIComponent(username)}`;
}
