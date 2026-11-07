#!/usr/bin/env node

import { spawn } from "node:child_process";

const children = [];

const childEnv = (overrides = {}) => ({
  ...process.env,
  ...overrides,
});

const api = spawn(process.execPath, ["dist-backend/backend/src/index.js"], {
  stdio: "inherit",
  env: childEnv(),
});

const wallet = spawn(process.execPath, ["dist-backend/wallet-service/src/index.js"], {
  stdio: "inherit",
  env: childEnv({ PORT: String(process.env.WALLET_RUNTIME_PORT || "4100") }),
});

children.push(api, wallet);

let stopping = false;

function shutdown(signal) {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const child of children) {
    try {
      child.kill(signal);
    } catch {
      // Child may already have exited.
    }
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

for (const child of children) {
  child.on("error", (error) => {
    console.error("[unified-service] child failed to start", error);
    shutdown("SIGTERM");
    process.exit(1);
  });

  child.on("exit", (code, signal) => {
    console.error(
      "[unified-service] child exited",
      child === api ? "api" : "wallet",
      { code, signal },
    );
    shutdown("SIGTERM");
    process.exit(code ?? 1);
  });
}
