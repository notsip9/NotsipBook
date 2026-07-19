import "../../backend/src/instrumentation";
import * as Sentry from "@sentry/node";
import { buildWalletApp } from "./app";
import { env } from "../../backend/src/lib/env";

async function start() {
  const app = await buildWalletApp();
  await app.listen({
    host: env.WALLET_API_HOST,
    port: Number(process.env.PORT ?? env.WALLET_API_PORT),
  });
}

start().catch((error) => {
  Sentry.captureException(error);
  console.error(error);
  process.exit(1);
});
