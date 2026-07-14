"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";

type LanNetworkHints = {
  ipAddress?: string | null;
  gateway?: string | null;
  netmask?: string | null;
  error?: string | null;
};

type PersistedBackendOrigin = {
  origin: string;
  savedAt: number;
};

type ResolvedBackendRuntime = {
  origin: string;
  apiBaseUrl: string;
  socketUrl: string;
};

type LanRuntimePlugin = {
  getNetworkHints: () => Promise<LanNetworkHints>;
};

const RAW_API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || "/api/v1";
const RAW_SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL?.trim() || undefined;
const RAW_AUTH_MODE = process.env.NEXT_PUBLIC_AUTH_MODE;
const PACKAGED_BACKEND_ORIGIN_KEY = "nb:runtime:backend-origin:v2";
const PACKAGED_BACKEND_ORIGIN_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const BACKEND_DISCOVERY_TIMEOUT_MS = 1500;
const DISCOVERY_CONCURRENCY = 12;
const DEFAULT_HTTPS_CANDIDATES = ["https://notsip", "https://notsip.local"];
const DEFAULT_HTTP_CANDIDATES = ["http://notsip", "http://notsip.local"];
const LanRuntime = registerPlugin<LanRuntimePlugin>("LanRuntime");

let resolvedRuntime: ResolvedBackendRuntime | null = null;
let resolvingRuntimePromise: Promise<ResolvedBackendRuntime> | null = null;

function canUseWindow() {
  return typeof window !== "undefined";
}

export function isNativeAppRuntime() {
  return canUseWindow() && Capacitor.isNativePlatform();
}

function normalizeOrigin(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim().replace(/\/$/, "");
  if (!trimmed) {
    return null;
  }

  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

function buildRuntime(origin: string): ResolvedBackendRuntime {
  const normalizedOrigin = origin.replace(/\/$/, "");
  return {
    origin: normalizedOrigin,
    apiBaseUrl: `${normalizedOrigin}/api/v1`,
    socketUrl: normalizedOrigin,
  };
}

function isPackagedNativeRuntime() {
  return isNativeAppRuntime() && window.location.hostname === "localhost";
}

function getStaticRuntime() {
  try {
    const apiUrl = new URL(RAW_API_BASE_URL, canUseWindow() ? window.location.origin : "http://localhost");
    return {
      origin: apiUrl.origin,
      apiBaseUrl: apiUrl.toString().replace(/\/$/, ""),
      socketUrl: normalizeOrigin(RAW_SOCKET_URL) ?? apiUrl.origin,
    };
  } catch {
    const origin = canUseWindow() ? window.location.origin : "http://localhost";
    return {
      origin,
      apiBaseUrl: RAW_API_BASE_URL,
      socketUrl: normalizeOrigin(RAW_SOCKET_URL) ?? origin,
    };
  }
}

function readPersistedBackendOrigin() {
  if (!canUseWindow()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(PACKAGED_BACKEND_ORIGIN_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as PersistedBackendOrigin;
    if (!parsed?.origin || typeof parsed.savedAt !== "number") {
      return null;
    }

    if (Date.now() - parsed.savedAt > PACKAGED_BACKEND_ORIGIN_TTL_MS) {
      window.localStorage.removeItem(PACKAGED_BACKEND_ORIGIN_KEY);
      return null;
    }

    return normalizeOrigin(parsed.origin);
  } catch {
    return null;
  }
}

function persistBackendOrigin(origin: string) {
  if (!canUseWindow()) {
    return;
  }

  try {
    window.localStorage.setItem(
      PACKAGED_BACKEND_ORIGIN_KEY,
      JSON.stringify({
        origin,
        savedAt: Date.now(),
      } satisfies PersistedBackendOrigin),
    );
  } catch {
    // Ignore persistence failures and keep runtime discovery in memory.
  }
}

function parseIpv4(value: string | null | undefined) {
  if (!value || !/^\d+\.\d+\.\d+\.\d+$/.test(value)) {
    return null;
  }

  const octets = value
    .split(".")
    .map((part) => Number(part))
    .filter((part) => Number.isInteger(part) && part >= 0 && part <= 255);

  return octets.length === 4 ? octets : null;
}

function buildSubnetCandidateOrigins(hints: LanNetworkHints) {
  const ownIp = parseIpv4(hints.ipAddress ?? null);
  const gateway = parseIpv4(hints.gateway ?? null);
  const baseIp = gateway ?? ownIp;

  if (!baseIp) {
    return [];
  }

  const prefix = `${baseIp[0]}.${baseIp[1]}.${baseIp[2]}`;
  const ownLast = ownIp?.[3];
  const gatewayLast = gateway?.[3];
  const preferred = [gatewayLast, 1, 2, 10, 20, 30, 50, 100, 150, 200, 222, 254].filter(
    (value): value is number => typeof value === "number" && value > 0 && value < 255,
  );

  const seen = new Set<number>();
  const hosts: number[] = [];

  for (const candidate of preferred) {
    if (candidate !== ownLast && !seen.has(candidate)) {
      seen.add(candidate);
      hosts.push(candidate);
    }
  }

  for (let host = 1; host <= 254; host += 1) {
    if (host === ownLast || seen.has(host)) {
      continue;
    }

    seen.add(host);
    hosts.push(host);
  }

  return hosts.flatMap((host) => [`https://${prefix}.${host}`, `http://${prefix}.${host}`]);
}

async function readNativeNetworkHints() {
  if (!isPackagedNativeRuntime()) {
    return {};
  }

  try {
    return await LanRuntime.getNetworkHints();
  } catch {
    return {};
  }
}

async function pingOrigin(origin: string) {
  const controller = new AbortController();
  const timeoutHandle = window.setTimeout(() => controller.abort(), BACKEND_DISCOVERY_TIMEOUT_MS);

  try {
    const response = await fetch(`${origin}/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      return false;
    }

    const payload = await response.json().catch(() => null);
    return payload?.status === "ok";
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeoutHandle);
  }
}

async function findReachableOrigin(origins: string[]) {
  if (origins.length === 0) {
    return null;
  }

  const queue = [...origins];
  let winner: string | null = null;

  const workers = Array.from({ length: Math.min(DISCOVERY_CONCURRENCY, queue.length) }, async () => {
    while (queue.length > 0 && !winner) {
      const candidate = queue.shift();
      if (!candidate) {
        return;
      }

      if (await pingOrigin(candidate)) {
        winner = candidate;
        return;
      }
    }
  });

  await Promise.all(workers);
  return winner;
}

async function findReachableOriginInSteps(candidateGroups: string[][]) {
  for (const candidates of candidateGroups) {
    const reachableOrigin = await findReachableOrigin(candidates);
    if (reachableOrigin) {
      return reachableOrigin;
    }
  }

  return null;
}

async function resolvePackagedRuntime() {
  const staticSocketOrigin = normalizeOrigin(RAW_SOCKET_URL);
  const staticApiOrigin = (() => {
    try {
      return new URL(RAW_API_BASE_URL).origin;
    } catch {
      return null;
    }
  })();

  const hints = await readNativeNetworkHints();
  const preferredCandidates = [
    readPersistedBackendOrigin(),
    staticSocketOrigin,
    staticApiOrigin,
    ...DEFAULT_HTTPS_CANDIDATES,
    ...DEFAULT_HTTP_CANDIDATES,
  ]
    .map((candidate) => normalizeOrigin(candidate))
    .filter((candidate, index, array): candidate is string => Boolean(candidate) && array.indexOf(candidate) === index);
  const subnetCandidates = buildSubnetCandidateOrigins(hints).filter((candidate) => !preferredCandidates.includes(candidate));
  const httpsPreferredCandidates = preferredCandidates.filter((candidate) => candidate.startsWith("https://"));
  const httpPreferredCandidates = preferredCandidates.filter((candidate) => candidate.startsWith("http://"));
  const httpsSubnetCandidates = subnetCandidates.filter((candidate) => candidate.startsWith("https://"));
  const httpSubnetCandidates = subnetCandidates.filter((candidate) => candidate.startsWith("http://"));
  const discoveredOrigin = await findReachableOriginInSteps([
    httpsPreferredCandidates,
    httpPreferredCandidates,
    httpsSubnetCandidates,
    httpSubnetCandidates,
  ]);
  if (!discoveredOrigin) {
    throw new Error("Connection unavailable right now. Try again when your connection is back.");
  }

  persistBackendOrigin(discoveredOrigin);
  return buildRuntime(discoveredOrigin);
}

export function getApiBaseUrl() {
  if (resolvedRuntime) {
    return resolvedRuntime.apiBaseUrl;
  }

  if (isPackagedNativeRuntime()) {
    const storedOrigin = readPersistedBackendOrigin();
    if (storedOrigin) {
      return buildRuntime(storedOrigin).apiBaseUrl;
    }
  }

  return getStaticRuntime().apiBaseUrl;
}

export async function resolveApiBaseUrl() {
  return (await resolveRuntimeConfig()).apiBaseUrl;
}

export function isEmbeddedTokenAuthEnabled() {
  return RAW_AUTH_MODE === "token" || isNativeAppRuntime();
}

export function getSocketUrl() {
  if (resolvedRuntime) {
    return resolvedRuntime.socketUrl;
  }

  if (isPackagedNativeRuntime()) {
    const storedOrigin = readPersistedBackendOrigin();
    if (storedOrigin) {
      return buildRuntime(storedOrigin).socketUrl;
    }
  }

  return getStaticRuntime().socketUrl;
}

export async function resolveSocketUrl() {
  return (await resolveRuntimeConfig()).socketUrl;
}

export async function resolveRuntimeConfig() {
  if (resolvedRuntime) {
    return resolvedRuntime;
  }

  if (!isPackagedNativeRuntime()) {
    resolvedRuntime = getStaticRuntime();
    return resolvedRuntime;
  }

  if (!resolvingRuntimePromise) {
    resolvingRuntimePromise = resolvePackagedRuntime()
      .then((runtime) => {
        resolvedRuntime = runtime;
        return runtime;
      })
      .finally(() => {
        resolvingRuntimePromise = null;
      });
  }

  return resolvingRuntimePromise;
}

export async function warmRuntimeConfig() {
  return resolveRuntimeConfig();
}

export function invalidateRuntimeConfig(options: { clearPersistedOrigin?: boolean } = {}) {
  resolvedRuntime = null;
  resolvingRuntimePromise = null;

  if (!options.clearPersistedOrigin || !canUseWindow()) {
    return;
  }

  try {
    window.localStorage.removeItem(PACKAGED_BACKEND_ORIGIN_KEY);
  } catch {
    // Ignore local persistence failures and fall back to fresh in-memory discovery.
  }
}

export function getApiOrigin() {
  if (resolvedRuntime) {
    return resolvedRuntime.origin;
  }

  if (isPackagedNativeRuntime()) {
    const storedOrigin = readPersistedBackendOrigin();
    if (storedOrigin) {
      return storedOrigin;
    }
  }

  return getStaticRuntime().origin;
}

export function resolveAppUrl(value: string) {
  if (!value) {
    return value;
  }

  try {
    return new URL(value, `${getApiOrigin()}/`).toString();
  } catch {
    return value;
  }
}
