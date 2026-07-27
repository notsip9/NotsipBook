#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { config as loadDotenv } from "dotenv";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const envFileIndex = args.indexOf("--file");
const envFile = envFileIndex >= 0 ? args[envFileIndex + 1] : ".env";
const timeoutIndex = args.indexOf("--timeout-ms");
const timeoutMs = timeoutIndex >= 0 ? Number(args[timeoutIndex + 1]) : 5_000;

function loadEnvFile(path) {
  const resolved = resolve(process.cwd(), path);
  if (existsSync(resolved)) {
    loadDotenv({ path: resolved, override: true });
  }
}

function value(key) {
  return String(process.env[key] ?? "").trim();
}

function joinUrl(base, path) {
  const url = new URL(base);
  url.pathname = path;
  url.search = "";
  url.hash = "";
  return url.toString();
}

async function fetchJson(url, timeout) {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
      },
    });
    const text = await response.text();
    let body = null;

    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text.slice(0, 500);
    }

    return {
      ok: response.ok,
      status: response.status,
      body,
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}

function printCheck(label, ok, details) {
  const status = ok ? "PASS" : "FAIL";
  console.log(`${status} ${label}${details ? ` - ${details}` : ""}`);
}

async function run() {
  loadEnvFile(envFile);

  const errors = [];
  const apiHealthUrl =
    value("OPS_API_HEALTH_URL") ||
    (value("APP_URL") ? joinUrl(value("APP_URL"), "/api/health") : "");
  const walletHealthUrl =
    value("OPS_WALLET_HEALTH_URL") || (value("WALLET_SERVICE_URL") ? joinUrl(value("WALLET_SERVICE_URL"), "/health") : "");

  if (!apiHealthUrl) {
    errors.push("OPS_API_HEALTH_URL or APP_URL is required.");
  }

  if (!walletHealthUrl) {
    errors.push("OPS_WALLET_HEALTH_URL or WALLET_SERVICE_URL is required.");
  }

  if (!value("DATABASE_URL")) {
    errors.push("DATABASE_URL is required.");
  }

  if (errors.length > 0) {
    errors.forEach((error) => printCheck("configuration", false, error));
    process.exit(1);
  }

  const apiHealth = await fetchJson(apiHealthUrl, timeoutMs).catch((error) => ({
    ok: false,
    status: 0,
    body: error instanceof Error ? error.message : String(error),
  }));
  printCheck("api health", apiHealth.ok, `${apiHealthUrl} -> HTTP ${apiHealth.status}`);

  const walletHealth = await fetchJson(walletHealthUrl, timeoutMs).catch((error) => ({
    ok: false,
    status: 0,
    body: error instanceof Error ? error.message : String(error),
  }));
  printCheck("wallet health", walletHealth.ok, `${walletHealthUrl} -> HTTP ${walletHealth.status}`);

  const prisma = new PrismaClient();

  let databaseOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseOk = true;
    printCheck("database connectivity", true);

    const [outboxBacklog, failedOutbox, pendingMedia, abandonedUploads, failedMedia, recentAuditLogs] = await Promise.all([
      prisma.appOutboxEvent.count({
        where: {
          status: {
            in: ["PENDING", "PROCESSING"],
          },
        },
      }),
      prisma.appOutboxEvent.count({
        where: {
          status: "FAILED",
        },
      }),
      prisma.mediaObject.count({
        where: {
          processingStatus: "PENDING",
          deletedAt: null,
          NOT: {
            processingMetadata: {
              path: ["uploadPending"],
              equals: true,
            },
          },
        },
      }),
      prisma.mediaObject.count({
        where: {
          processingStatus: "PENDING",
          deletedAt: null,
          createdAt: {
            lte: new Date(Date.now() - 6 * 60 * 60 * 1000),
          },
          processingMetadata: {
            path: ["uploadPending"],
            equals: true,
          },
        },
      }),
      prisma.mediaObject.count({
        where: {
          processingStatus: "FAILED",
          deletedAt: null,
        },
      }),
      prisma.auditLog.count({
        where: {
          createdAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
          },
        },
      }),
    ]);

    printCheck("wallet outbox backlog", failedOutbox === 0, `${outboxBacklog} active, ${failedOutbox} failed`);
    printCheck("media processing backlog", failedMedia === 0, `${pendingMedia} pending, ${failedMedia} failed`);
    printCheck("abandoned upload reservations", abandonedUploads === 0, `${abandonedUploads} stale`);
    printCheck("audit log table", true, `${recentAuditLogs} records in the last 24h`);
  } catch (error) {
    printCheck("database connectivity", false, error instanceof Error ? error.message : String(error));
  } finally {
    await prisma.$disconnect();
  }

  if (!apiHealth.ok || !walletHealth.ok || !databaseOk) {
    process.exit(1);
  }

  if (apiHealth.body?.redis?.configured && apiHealth.body.redis.status !== "ready") {
    printCheck("api redis readiness", false, `status=${apiHealth.body.redis.status}`);
    process.exit(1);
  }

  if (walletHealth.body?.redis?.configured && walletHealth.body.redis.status !== "ready") {
    printCheck("wallet redis readiness", false, `status=${walletHealth.body.redis.status}`);
    process.exit(1);
  }

  console.log("Production health report completed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
