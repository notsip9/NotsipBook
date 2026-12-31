import { config } from "dotenv";
import { z } from "zod";

config();

const optionalString = z.preprocess((value) => {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}, z.string().optional());

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value !== "string") {
    return value;
  }

  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off", ""].includes(normalized)) {
    return false;
  }

  return value;
}, z.boolean().default(false));

const publicAssetBaseSchema = z
  .string()
  .min(1)
  .refine((value) => value.startsWith("/") || /^https?:\/\//.test(value), {
    message: "S3_PUBLIC_URL must be an absolute http(s) URL or an absolute path.",
  });

const rtcIceServerSchema = z.object({
  urls: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  username: z.string().optional(),
  credential: z.string().optional(),
  credentialType: z.literal("password").optional(),
});

const webrtcIceServersSchema = z.preprocess((value) => {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}, z.array(rtcIceServerSchema).default([
  {
    urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
  },
]));

const stringListSchema = z.preprocess((value) => {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return [];
  }

  return trimmed
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}, z.array(z.string().min(1)).default([]));

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1),
    APP_URL: z.string().url().default("https://notsip"),
    AUTH_URL: z.string().url().default("https://notsip"),
    API_URL: z.string().url().default("https://notsip/api"),
    MEDIA_BACKEND: z.enum(["local", "s3"]).default("local"),
    LOCAL_MEDIA_ROOT: z.string().default("public/storage"),
    MEDIA_CDN_URL: optionalString,
    MEDIA_FFMPEG_PATH: optionalString,
    APP_ORIGINS: z
      .string()
      .default(
        "https://notsip,https://notsip.local,https://localhost,https://127.0.0.1,https://app.notsip.book,https://auth.notsip.book,https://api.notsip.book,http://localhost:3000,http://127.0.0.1:3000,http://localhost,http://127.0.0.1,http://localhost:8081,http://127.0.0.1:8081,http://localhost:19006,http://127.0.0.1:19006",
      )
      .transform((value) =>
        value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    COOKIE_DOMAIN: optionalString,
    COOKIE_SECURE: booleanFromEnv,
    API_HOST: z.string().default("0.0.0.0"),
    API_PORT: z.coerce.number().int().positive().default(4000),
    WALLET_API_HOST: z.string().default("0.0.0.0"),
    WALLET_API_PORT: z.coerce.number().int().positive().default(4100),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(12000),
    RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
    JWT_SECRET: z.string().min(16),
    JWT_ISSUER: z.string().default("notsip-auth"),
    JWT_AUDIENCE: z.string().default("notsipbook"),
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(30),
    // Sliding sessions: every refresh rotates the token and extends expiry, so a
    // signed-in mobile user keeps access until they log out or an operator revokes
    // the session (for example to force a re-login after a release).
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(3650),
    S3_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().default("us-east-1"),
    S3_ACCESS_KEY: z.string().optional(),
    S3_SECRET_KEY: z.string().optional(),
    S3_BUCKET: z.string().default("notsipbook"),
    S3_PUBLIC_URL: publicAssetBaseSchema.default("/storage/notsipbook"),
    REDIS_URL: optionalString,
    SOCKET_REDIS_ENABLED: booleanFromEnv,
    WALLET_SERVICE_URL: z.string().url().default("http://127.0.0.1:4100"),
    INTERNAL_SERVICE_TOKEN: z.string().min(16).default("dev-notsipbook-internal-token"),
    PLATFORM_TREASURY_USER_ID: optionalString,
    QUEUE_PREFIX: z.string().default("notsipbook"),
    MEDIA_JOB_CONCURRENCY: z.coerce.number().int().positive().default(2),
    GENERAL_JOB_CONCURRENCY: z.coerce.number().int().positive().default(4),
    MEDIA_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24 * 7),
    RELEASE_GITHUB_REPOSITORY: optionalString,
    RELEASE_GITHUB_TOKEN: optionalString,
    RELEASE_GITHUB_WORKFLOW: z.string().default("release.yml"),
    RELEASE_GITHUB_REF: z.string().default("main"),
    PRESENCE_TTL_SECONDS: z.coerce.number().int().positive().default(75),
    PRESENCE_HEARTBEAT_INTERVAL_SECONDS: z.coerce.number().int().positive().default(25),
    DEFAULT_CALL_RINGTONE_URL: z.string().default("/sounds/default-ringtone.mp3"),
    WEBRTC_ICE_SERVERS: webrtcIceServersSchema,
    WEBRTC_TURN_URLS: stringListSchema,
    WEBRTC_TURN_USERNAME: optionalString,
    WEBRTC_TURN_CREDENTIAL: optionalString,
    WEBRTC_TURN_SECRET: optionalString,
    WEBRTC_TURN_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
    MTN_MOMO_ENABLED: booleanFromEnv,
    MTN_MOMO_BASE_URL: z.string().url().default("https://sandbox.momodeveloper.mtn.com"),
    MTN_TARGET_ENVIRONMENT: z.string().default("sandbox"),
    MTN_SUBSCRIPTION_KEY: optionalString,
    MTN_API_USER_ID: optionalString,
    MTN_API_KEY: optionalString,
    MTN_CALLBACK_HOST: optionalString,
    MTN_CALLBACK_BASE_URL: optionalString,
    MTN_CALLBACK_SECRET: optionalString,
    MTN_CALLBACK_IP_ALLOWLIST: stringListSchema,
    MTN_DEFAULT_CURRENCY: z.string().default("EUR"),
    MTN_DEFAULT_COUNTRY_CODE: z.string().default("250"),
    MTN_BUSINESS_NUMBER: optionalString,
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV !== "production") {
      return;
    }

    if (!value.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "COOKIE_SECURE must be enabled in production.",
        path: ["COOKIE_SECURE"],
      });
    }

    if (value.ACCESS_TOKEN_TTL_MINUTES > 60) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ACCESS_TOKEN_TTL_MINUTES should not exceed 60 minutes in production.",
        path: ["ACCESS_TOKEN_TTL_MINUTES"],
      });
    }

    if (value.JWT_SECRET.toLowerCase().includes("change-me")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "JWT_SECRET must be replaced with a production-grade random secret.",
        path: ["JWT_SECRET"],
      });
    }

    if (
      value.INTERNAL_SERVICE_TOKEN === "dev-notsipbook-internal-token" ||
      value.INTERNAL_SERVICE_TOKEN.toLowerCase().includes("change-me")
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "INTERNAL_SERVICE_TOKEN must be replaced with a production-grade random secret.",
        path: ["INTERNAL_SERVICE_TOKEN"],
      });
    }

    if (value.WEBRTC_TURN_SECRET === "openrelayprojectsecret") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "WEBRTC_TURN_SECRET must be replaced before production use.",
        path: ["WEBRTC_TURN_SECRET"],
      });
    }
  });

export const env = envSchema.parse(process.env);
export const isProduction = env.NODE_ENV === "production";
