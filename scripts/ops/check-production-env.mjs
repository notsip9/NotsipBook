#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const envFileIndex = args.indexOf("--file");
const envFile = envFileIndex >= 0 ? args[envFileIndex + 1] : ".env";

function parseEnvFile(path) {
  if (!existsSync(path)) {
    return {};
  }

  const parsed = {};
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separator = trimmed.indexOf("=");
    if (separator < 0) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }

  return parsed;
}

const fileEnv = parseEnvFile(resolve(process.cwd(), envFile));
const env = {
  ...fileEnv,
  ...process.env,
};
const errors = [];
const warnings = [];

function value(key) {
  return String(env[key] ?? "").trim();
}

function isTruthy(key) {
  return /^(1|true|yes|on)$/i.test(value(key));
}

function isPlaceholder(raw) {
  const normalized = String(raw ?? "").toLowerCase();
  return (
    !normalized ||
    normalized.includes("change-me") ||
    normalized.includes("replace-with") ||
    normalized.includes("dev-notsipbook")
  );
}

function addRequired(key, message = `${key} is required.`) {
  if (!value(key)) {
    errors.push(message);
  }
}

function assertHttpsUrl(key) {
  const raw = value(key);
  if (!raw) {
    errors.push(`${key} is required.`);
    return;
  }

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") {
      errors.push(`${key} must use https in production.`);
    }
  } catch {
    errors.push(`${key} must be a valid absolute URL.`);
  }
}

function includesLocalhost(raw) {
  return /(^|[/:,.])(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[?::1\]?)(?=$|[/:,.])/i.test(raw);
}

if (value("NODE_ENV") !== "production") {
  errors.push("NODE_ENV must be production for production deployments.");
}

["DATABASE_URL", "REDIS_URL", "APP_ORIGINS"].forEach((key) => addRequired(key));
["APP_URL", "AUTH_URL", "API_URL"].forEach(assertHttpsUrl);

if (!isTruthy("COOKIE_SECURE")) {
  errors.push("COOKIE_SECURE must be true in production.");
}

if (isPlaceholder(value("JWT_SECRET")) || value("JWT_SECRET").length < 32) {
  errors.push("JWT_SECRET must be a non-placeholder random secret of at least 32 characters.");
}

if (isPlaceholder(value("INTERNAL_SERVICE_TOKEN")) || value("INTERNAL_SERVICE_TOKEN").length < 32) {
  errors.push("INTERNAL_SERVICE_TOKEN must be a non-placeholder random secret of at least 32 characters.");
}

if (value("MEDIA_BACKEND") !== "s3") {
  warnings.push("MEDIA_BACKEND is not s3. Local media storage is not suitable for multi-instance production.");
}

if (value("MEDIA_BACKEND") === "s3") {
  ["S3_ENDPOINT", "S3_REGION", "S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_BUCKET", "S3_PUBLIC_URL"].forEach((key) =>
    addRequired(key, `${key} is required when MEDIA_BACKEND=s3.`),
  );
  ["S3_ACCESS_KEY", "S3_SECRET_KEY"].forEach((key) => {
    if (isPlaceholder(value(key))) {
      errors.push(`${key} must be replaced with a real object-storage credential.`);
    }
  });
}

const appOrigins = value("APP_ORIGINS")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
if (appOrigins.length === 0) {
  errors.push("APP_ORIGINS must list every browser origin allowed to use cookie auth.");
}
for (const origin of appOrigins) {
  if (origin.startsWith("http://")) {
    warnings.push(`APP_ORIGINS includes an insecure HTTP origin: ${origin}`);
  }
  if (includesLocalhost(origin)) {
    warnings.push(`APP_ORIGINS includes a local-only origin: ${origin}`);
  }
}

if (includesLocalhost(value("DATABASE_URL"))) {
  warnings.push("DATABASE_URL points at localhost. Confirm this is intentional for the target deployment.");
}

if (includesLocalhost(value("REDIS_URL"))) {
  warnings.push("REDIS_URL points at localhost. Confirm this is intentional for the target deployment.");
}

if (!isTruthy("SOCKET_REDIS_ENABLED")) {
  warnings.push("SOCKET_REDIS_ENABLED is not true. Multi-instance realtime fanout will not work.");
}

if (!value("WEBRTC_TURN_URLS")) {
  warnings.push("WEBRTC_TURN_URLS is empty. Calls may fail across NATs without TURN.");
} else if (!value("WEBRTC_TURN_SECRET") && (!value("WEBRTC_TURN_USERNAME") || !value("WEBRTC_TURN_CREDENTIAL"))) {
  warnings.push("TURN URLs are configured without TURN credentials.");
} else if (
  (value("WEBRTC_TURN_SECRET") && isPlaceholder(value("WEBRTC_TURN_SECRET"))) ||
  (value("WEBRTC_TURN_USERNAME") && isPlaceholder(value("WEBRTC_TURN_USERNAME"))) ||
  (value("WEBRTC_TURN_CREDENTIAL") && isPlaceholder(value("WEBRTC_TURN_CREDENTIAL")))
) {
  errors.push("TURN credentials must not contain placeholders when TURN is configured.");
}

if (Number(value("ACCESS_TOKEN_TTL_MINUTES") || 30) > 60) {
  errors.push("ACCESS_TOKEN_TTL_MINUTES must be 60 or lower in production.");
}

if (Number(value("RATE_LIMIT_MAX") || 0) > 5000) {
  warnings.push("RATE_LIMIT_MAX is high. Confirm edge/CDN rate limiting is also enabled.");
}

if (!value("COOKIE_DOMAIN")) {
  warnings.push("COOKIE_DOMAIN is empty. This is fine for single-origin deployment; configure it for shared subdomains.");
}

if (!value("SENTRY_DSN")) {
  warnings.push("SENTRY_DSN is empty. Server errors will not be sent to Sentry.");
}

if (!value("NEXT_PUBLIC_SENTRY_DSN")) {
  warnings.push("NEXT_PUBLIC_SENTRY_DSN is empty. Browser errors will not be sent to Sentry.");
}

if (warnings.length > 0) {
  console.warn("Production environment warnings:");
  warnings.forEach((warning) => console.warn(`- ${warning}`));
}

if (errors.length > 0) {
  console.error("Production environment errors:");
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`Production environment check passed for ${envFile}.`);
