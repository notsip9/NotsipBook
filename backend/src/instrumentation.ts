import * as Sentry from "@sentry/node";
import { scrubSentryEvent } from "../../lib/sentry-event";

const dsn = process.env.SENTRY_DSN?.trim();
const configuredSampleRate = Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? "0");
const tracesSampleRate =
  Number.isFinite(configuredSampleRate) && configuredSampleRate >= 0 && configuredSampleRate <= 1
    ? configuredSampleRate
    : 0;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  sendDefaultPii: false,
  tracesSampleRate,
  integrations: [
    Sentry.fastifyIntegration({
      shouldHandleError(_error, _request, reply) {
        return reply.statusCode >= 500;
      },
    }),
  ],
  beforeSend: scrubSentryEvent,
});
