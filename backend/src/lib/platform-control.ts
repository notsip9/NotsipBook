import type { PrismaClient } from "@prisma/client";
import { serviceUnavailable } from "./errors";

export const CORE_FEATURES = [
  {
    key: "social.posts",
    name: "Posts",
    description: "Create and publish feed posts with image or video media.",
    category: "Social",
  },
  {
    key: "social.reels",
    name: "Reels",
    description: "Create and publish short-form video reels.",
    category: "Social",
  },
  {
    key: "social.statuses",
    name: "Statuses",
    description: "Publish 24-hour image, video, and text statuses.",
    category: "Social",
  },
  {
    key: "messaging.text",
    name: "Chat messages",
    description: "Send text messages in private and group conversations.",
    category: "Messaging",
  },
  {
    key: "messaging.attachments",
    name: "Chat attachments",
    description: "Send and receive images, video, audio, and documents in chat.",
    category: "Messaging",
  },
  {
    key: "messaging.voice",
    name: "Voice messages",
    description: "Record and send voice messages.",
    category: "Messaging",
  },
  {
    key: "calls.voice",
    name: "Voice calls",
    description: "Start and receive voice calls.",
    category: "Communication",
  },
  {
    key: "calls.video",
    name: "Video calls",
    description: "Start and receive video calls.",
    category: "Communication",
  },
  {
    key: "account.registration",
    name: "New registrations",
    description: "Allow new users to create accounts.",
    category: "Account",
  },
  {
    key: "wallet.transfers",
    name: "NotsipBooks transfers",
    description: "Send wallet transfers from a chat.",
    category: "Wallet",
  },
  {
    key: "communities",
    name: "Communities",
    description: "Create and manage communities and groups.",
    category: "Social",
  },
] as const;

export const PLATFORM_MODULES = [
  {
    key: "identity",
    name: "Identity and sessions",
    description: "Authentication, account status, roles, sessions, and permissions.",
    featureKey: "account.registration",
  },
  {
    key: "social",
    name: "Social feed",
    description: "Posts, reels, statuses, engagement, follows, and moderation.",
    featureKey: "social.posts",
  },
  {
    key: "messaging",
    name: "Messaging",
    description: "Chats, realtime delivery, attachments, offline outbox, and voice messages.",
    featureKey: "messaging.text",
  },
  {
    key: "calls",
    name: "Calls",
    description: "WebRTC voice and video calling with realtime signaling.",
    featureKey: "calls.voice",
  },
  {
    key: "wallet",
    name: "NotsipBooks wallet",
    description: "Wallet accounts, transfers, agent operations, and immutable ledger records.",
    featureKey: "wallet.transfers",
  },
  {
    key: "communities",
    name: "Communities",
    description: "Community membership, groups, announcements, and moderation.",
    featureKey: "communities",
  },
  {
    key: "media",
    name: "Media pipeline",
    description: "Local or S3 storage, access control, thumbnails, and video processing.",
    featureKey: "messaging.attachments",
  },
  {
    key: "operations",
    name: "Operations platform",
    description: "Admin, employee, agent, support, trust, audit, and health workflows.",
    featureKey: null,
  },
] as const;

const DEFAULT_MAINTENANCE_MESSAGE =
  "NotsipBook is temporarily offline while we complete technical maintenance. Please try again shortly.";

function settingValue<T>(settings: Map<string, { value: unknown }>, key: string, fallback: T) {
  const value = settings.get(key)?.value;
  return value === undefined ? fallback : (value as T);
}

export async function getPlatformRuntime(prisma: PrismaClient) {
  const [settings, managedFeatures] = await Promise.all([
    prisma.platformSetting.findMany({
      where: {
        key: {
          in: ["maintenance.enabled", "maintenance.message"],
        },
      },
      select: {
        key: true,
        value: true,
        updatedAt: true,
      },
    }),
    prisma.managedFeature.findMany({
      select: {
        key: true,
        name: true,
        description: true,
        category: true,
        enabled: true,
        isCore: true,
        updatedAt: true,
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
  ]);

  const settingsByKey = new Map(settings.map((setting) => [setting.key, setting]));
  const managedByKey = new Map(managedFeatures.map((feature) => [feature.key, feature]));
  const features = [
    ...CORE_FEATURES.map((feature) => {
      const managed = managedByKey.get(feature.key);
      return {
        ...feature,
        enabled: managed?.enabled ?? true,
        isCore: true,
        updatedAt: managed?.updatedAt?.toISOString() ?? null,
      };
    }),
    ...managedFeatures
      .filter((feature) => !CORE_FEATURES.some((coreFeature) => coreFeature.key === feature.key))
      .map((feature) => ({
        key: feature.key,
        name: feature.name,
        description: feature.description,
        category: feature.category,
        enabled: feature.enabled,
        isCore: feature.isCore,
        updatedAt: feature.updatedAt.toISOString(),
      })),
  ];

  return {
    maintenance: {
      enabled: Boolean(settingValue(settingsByKey, "maintenance.enabled", false)),
      message: String(settingValue(settingsByKey, "maintenance.message", DEFAULT_MAINTENANCE_MESSAGE)),
      updatedAt:
        settingsByKey.get("maintenance.enabled")?.updatedAt?.toISOString() ??
        settingsByKey.get("maintenance.message")?.updatedAt?.toISOString() ??
        null,
    },
    features,
    modules: PLATFORM_MODULES.map((module) => ({
      ...module,
      enabled: module.featureKey ? features.find((feature) => feature.key === module.featureKey)?.enabled ?? true : true,
    })),
  };
}

export async function isPlatformFeatureEnabled(prisma: PrismaClient, key: string) {
  const managed = await prisma.managedFeature.findUnique({
    where: { key },
    select: { enabled: true },
  });

  if (managed) {
    return managed.enabled;
  }

  return CORE_FEATURES.some((feature) => feature.key === key);
}

export async function assertPlatformFeatureEnabled(prisma: PrismaClient, key: string, message?: string) {
  if (!(await isPlatformFeatureEnabled(prisma, key))) {
    throw serviceUnavailable(message ?? "This feature is temporarily unavailable.");
  }
}

export async function isPlatformInMaintenance(prisma: PrismaClient) {
  const setting = await prisma.platformSetting.findUnique({
    where: { key: "maintenance.enabled" },
    select: { value: true },
  });
  return Boolean(setting?.value);
}

export { DEFAULT_MAINTENANCE_MESSAGE };
