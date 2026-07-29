import type { Prisma, PrismaClient } from "@prisma/client";
import { presenceStore } from "./presence";

export const defaultPrivacySettings = {
  profileVisibility: "public",
  messagePermissions: "friends",
  showOnlineStatus: true,
  privateAccount: false,
  showLastSeen: true,
  allowFollowersToMessage: true,
};

export const defaultNotificationPreferences = {
  friendRequests: true,
  likes: true,
  comments: true,
  messages: true,
  followers: true,
  follows: true,
  calls: true,
};

export const selfUserSummarySelect = {
  id: true,
  username: true,
  email: true,
  bio: true,
  accountType: true,
  verificationStatus: true,
  verifiedAt: true,
  verifiedCredentialSummary: true,
  profilePictureUrl: true,
  coverPhotoUrl: true,
  dateOfBirth: true,
  themePreference: true,
  privacySettings: true,
  notificationPreferences: true,
  createdAt: true,
  updatedAt: true,
  lastActive: true,
  lastLogin: true,
  isOnline: true,
  role: true,
  status: true,
  statusReason: true,
  suspendedUntil: true,
} satisfies Prisma.UserSelect;

export const viewerFacingUserSelect = {
  id: true,
  username: true,
  bio: true,
  accountType: true,
  verificationStatus: true,
  verifiedAt: true,
  verifiedCredentialSummary: true,
  profilePictureUrl: true,
  coverPhotoUrl: true,
  createdAt: true,
  isOnline: true,
  lastActive: true,
  privacySettings: true,
} satisfies Prisma.UserSelect;

export const notificationActorSelect = {
  id: true,
  username: true,
  profilePictureUrl: true,
} satisfies Prisma.UserSelect;

type ViewerFacingUser = Prisma.UserGetPayload<{
  select: typeof viewerFacingUserSelect;
}>;

type PresenceCapableUser = {
  id: string;
  isOnline: boolean;
};

export function resolveProfileVisibility(privacySettings: unknown) {
  const settings =
    privacySettings && typeof privacySettings === "object" && !Array.isArray(privacySettings)
      ? (privacySettings as Record<string, unknown>)
      : {};

  if (typeof settings.privateAccount === "boolean") {
    return settings.privateAccount ? "FRIENDS_ONLY" : "PUBLIC";
  }

  const legacyVisibility =
    typeof settings.profileVisibility === "string" ? settings.profileVisibility.trim().toLowerCase() : "";
  if (legacyVisibility === "private") {
    return "PRIVATE" as const;
  }

  if (legacyVisibility === "friends") {
    return "FRIENDS_ONLY" as const;
  }

  return "PUBLIC" as const;
}

export function shouldExposePresence(privacySettings: unknown, isSelf: boolean, isFriend: boolean) {
  if (isSelf) {
    return true;
  }

  const settings =
    privacySettings && typeof privacySettings === "object" && !Array.isArray(privacySettings)
      ? (privacySettings as Record<string, unknown>)
      : {};
  const explicitShowLastSeen =
    typeof settings.showLastSeen === "boolean"
      ? settings.showLastSeen
      : typeof settings.showOnlineStatus === "boolean"
        ? settings.showOnlineStatus
        : true;

  if (!explicitShowLastSeen) {
    return false;
  }

  const visibility = resolveProfileVisibility(settings);
  if (visibility === "PRIVATE") {
    return false;
  }

  if (visibility === "FRIENDS_ONLY") {
    return isFriend;
  }

  return true;
}

export function serializeViewerFacingUser(
  user: ViewerFacingUser,
  options: {
    isSelf?: boolean;
    isFriend?: boolean;
    isOnline?: boolean;
  } = {},
) {
  const isSelf = options.isSelf ?? false;
  const isFriend = options.isFriend ?? false;
  const isOnline = options.isOnline ?? user.isOnline;

  return {
    id: user.id,
    username: user.username,
    bio: user.bio,
    accountType: user.accountType,
    verificationStatus: user.verificationStatus,
    verifiedAt: user.verifiedAt,
    verifiedCredentialSummary: user.verifiedCredentialSummary,
    profilePictureUrl: user.profilePictureUrl,
    coverPhotoUrl: user.coverPhotoUrl,
    createdAt: user.createdAt,
    isOnline: shouldExposePresence(user.privacySettings, isSelf, isFriend) ? isOnline : false,
  };
}

export async function getLivePresenceByUserIds(userIds: string[]) {
  const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueUserIds.length === 0) {
    return new Map<string, boolean>();
  }

  const entries = await Promise.all(
    uniqueUserIds.map(async (userId) => [userId, await presenceStore.isOnline(userId)] as const),
  );
  return new Map(entries);
}

export async function withLivePresence<TUser extends PresenceCapableUser>(users: TUser[]) {
  const livePresenceByUserId = await getLivePresenceByUserIds(users.map((user) => user.id));
  return users.map((user) => ({
    ...user,
    isOnline: livePresenceByUserId.get(user.id) ?? user.isOnline,
  }));
}

export async function getUserStats(prisma: PrismaClient, userId: string) {
  const [friends, followers, following, posts, reels] = await Promise.all([
    prisma.friendship.count({
      where: {
        status: "ACCEPTED",
        OR: [{ requesterId: userId }, { receiverId: userId }],
      },
    }),
    prisma.follow.count({
      where: {
        followingId: userId,
      },
    }),
    prisma.follow.count({
      where: {
        followerId: userId,
      },
    }),
    prisma.post.count({
      where: {
        userId,
      },
    }),
    prisma.reel.count({
      where: {
        userId,
      },
    }),
  ]);

  return { friends, followers, following, posts, reels };
}
