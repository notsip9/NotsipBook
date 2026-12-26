/**
 * In-process scheduler for the daily NB Merkle anchor.
 *
 * Railway runs the API and wallet service from `start-unified-service.mjs`
 * without a separate worker process, so the API also ticks the anchor job.
 * It runs once shortly after boot and then hourly; `runDailyAnchor` is
 * idempotent, so repeated ticks only retry failed/still-pending days.
 */

import type { PrismaClient } from "@prisma/client";
import { runDailyAnchor } from "../../../wallet-service/src/lib/nb-anchors";

const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

let interval: ReturnType<typeof setInterval> | null = null;
let initialTimer: ReturnType<typeof setTimeout> | null = null;
let inFlight = false;
let schedulerPrisma: PrismaClient | null = null;
let lastReported = "";

async function tick() {
  if (inFlight || !schedulerPrisma) {
    return;
  }
  inFlight = true;
  try {
    const yesterday = new Date(Date.now() - ONE_DAY_MS);
    const manifest = await runDailyAnchor(schedulerPrisma, yesterday);
    const key = `${manifest.date}:${manifest.status}:${manifest.entryCount > 0 ? "entries" : "empty"}`;
    if (key !== lastReported) {
      lastReported = key;
      console.log("[nb-anchor] daily manifest", {
        date: manifest.date,
        status: manifest.status,
        entryCount: manifest.entryCount,
        proofAvailable: manifest.proofAvailable,
        failureNote: manifest.failureNote,
      });
    }
  } catch (error) {
    console.error("[nb-anchor] scheduled anchor run failed", error instanceof Error ? error.message : error);
  } finally {
    inFlight = false;
  }
}

export function startNbAnchorScheduler(prisma: PrismaClient) {
  if (process.env.NB_ANCHOR_SCHEDULER_DISABLED === "true" || interval) {
    return;
  }
  schedulerPrisma = prisma;
  const initialDelay = Math.max(Number(process.env.NB_ANCHOR_INITIAL_DELAY_MS ?? 20_000), 0);

  initialTimer = setTimeout(() => {
    void tick();
  }, initialDelay);
  initialTimer.unref?.();

  interval = setInterval(() => {
    void tick();
  }, ONE_HOUR_MS);
  interval.unref?.();
}

export function stopNbAnchorScheduler() {
  if (initialTimer) {
    clearTimeout(initialTimer);
    initialTimer = null;
  }
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
  schedulerPrisma = null;
}
