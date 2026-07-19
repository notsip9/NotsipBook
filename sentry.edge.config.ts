import * as Sentry from "@sentry/nextjs";
import { scrubSentryEvent } from "./lib/sentry-event";

const dsn = process.env.SENTRY_DSN?.trim();
const configuredSampleRate = Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? "0");
const tracesSampleRate =
  Number.isFinite(configuredSampleRate) && configuredSampleRate >= 0 && configuredSampleRate <= 1
    ? configuredSampleRate
    : 0;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  sendDefaultPii: false,
  tracesSampleRate,
  beforeSend: scrubSentryEvent,
});
