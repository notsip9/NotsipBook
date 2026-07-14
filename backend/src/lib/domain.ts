import { badRequest } from "./errors";

export const NOTSIP_DOMAIN = "notsip.book";

const usernamePattern = /^[a-z0-9](?:[a-z0-9._-]{1,30}[a-z0-9])?$/i;

export function normalizeUsername(username: string) {
  const normalized = username.trim().toLowerCase();
  if (!usernamePattern.test(normalized)) {
    throw badRequest("Username must be 3-32 characters and use letters, numbers, dots, underscores, or hyphens.");
  }

  return normalized;
}

export function buildNotsipEmail(username: string) {
  return `${normalizeUsername(username)}@${NOTSIP_DOMAIN}`;
}

export function assertNotsipEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  const [localPart, domain] = normalized.split("@");

  if (!localPart || domain !== NOTSIP_DOMAIN) {
    throw badRequest(`Only @${NOTSIP_DOMAIN} accounts are allowed.`);
  }

  normalizeUsername(localPart);
  return normalized;
}

export function normalizeLoginIdentifier(value: string) {
  const trimmed = value.trim().toLowerCase();

  if (trimmed.includes("@")) {
    return assertNotsipEmail(trimmed);
  }

  return buildNotsipEmail(trimmed);
}

export function usernameFromEmail(email: string) {
  return assertNotsipEmail(email).split("@")[0]!;
}
