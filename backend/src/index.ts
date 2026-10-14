import "./instrumentation";
import * as Sentry from "@sentry/node";
import { buildApp } from "./app";
import { env } from "./lib/env";

async function start() {
  console.log("[railway-startup] entering buildApp");
  const app = await buildApp();
  console.log("[railway-startup] buildApp completed; starting listener", { host: env.API_HOST, port: Number(process.env.PORT ?? env.API_PORT) });
  await app.listen({
    host: env.API_HOST,
    port: Number(process.env.PORT ?? env.API_PORT),
  });
}

start().catch((error) => {
  Sentry.captureException(error);
  console.error(error);
  process.exit(1);
});
