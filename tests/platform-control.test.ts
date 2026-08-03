import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import {
  assertPlatformFeatureEnabled,
  CORE_FEATURES,
  getPlatformRuntime,
  isPlatformFeatureEnabled,
} from "../backend/src/lib/platform-control";

describe("platform control", () => {
  it("combines core defaults, persisted overrides, and custom features", async () => {
    const updatedAt = new Date("2026-08-02T00:00:00.000Z");
    const prisma = {
      platformSetting: {
        findMany: async () => [
          { key: "maintenance.enabled", value: true, updatedAt },
          { key: "maintenance.message", value: "Scheduled maintenance is active.", updatedAt },
        ],
      },
      managedFeature: {
        findMany: async () => [
          {
            key: "social.posts",
            name: "Posts",
            description: "Create and publish feed posts with image or video media.",
            category: "Social",
            enabled: false,
            isCore: true,
            updatedAt,
          },
          {
            key: "labs.example",
            name: "Example lab",
            description: "A custom capability managed by an administrator.",
            category: "Labs",
            enabled: true,
            isCore: false,
            updatedAt,
          },
        ],
      },
    } as unknown as PrismaClient;

    const runtime = await getPlatformRuntime(prisma);

    assert.equal(runtime.maintenance.enabled, true);
    assert.equal(runtime.maintenance.message, "Scheduled maintenance is active.");
    assert.equal(runtime.features.find((feature) => feature.key === "social.posts")?.enabled, false);
    assert.equal(runtime.features.find((feature) => feature.key === "social.reels")?.enabled, true);
    assert.equal(runtime.features.find((feature) => feature.key === "labs.example")?.enabled, true);
    assert.equal(runtime.features.length, CORE_FEATURES.length + 1);
    assert.equal(runtime.modules.find((module) => module.key === "social")?.enabled, false);
  });

  it("defaults known core features on and unknown features off", async () => {
    const prisma = {
      managedFeature: {
        findUnique: async () => null,
      },
    } as unknown as PrismaClient;

    assert.equal(await isPlatformFeatureEnabled(prisma, "messaging.attachments"), true);
    assert.equal(await isPlatformFeatureEnabled(prisma, "unknown.feature"), false);
  });

  it("honors a persisted switch and rejects disabled operations", async () => {
    const prisma = {
      managedFeature: {
        findUnique: async () => ({ enabled: false }),
      },
    } as unknown as PrismaClient;

    assert.equal(await isPlatformFeatureEnabled(prisma, "social.statuses"), false);
    await assert.rejects(
      assertPlatformFeatureEnabled(prisma, "social.statuses", "Status publishing is paused."),
      (error: unknown) => {
        assert.equal(
          (error as { statusCode?: number }).statusCode,
          503,
        );
        assert.equal((error as Error).message, "Status publishing is paused.");
        return true;
      },
    );
  });
});
