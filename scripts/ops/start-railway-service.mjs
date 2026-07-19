#!/usr/bin/env node

const entrypoints = {
  api: "../../dist-backend/backend/src/index.js",
  wallet: "../../dist-backend/wallet-service/src/index.js",
  worker: "../../dist-backend/workers/src/index.js",
};

const role = String(process.env.SERVICE_ROLE ?? "").trim().toLowerCase();
const entrypoint = entrypoints[role];

if (!entrypoint) {
  console.error(
    `SERVICE_ROLE must be one of: ${Object.keys(entrypoints).join(", ")}.`,
  );
  process.exit(1);
}

await import(new URL(entrypoint, import.meta.url));
