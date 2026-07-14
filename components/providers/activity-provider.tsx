"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api/client";
import { getApiResourceCache, subscribeToApiResourceChanges } from "@/hooks/use-api-resource";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { useRealtime } from "@/components/providers/realtime-provider";

type ChatSummary = {
  id: string;
  type: "PRIVATE" | "GROUP" | "COMMUNITY";
  unreadCount: number;
};

type UpdateFeedItem = {
  id: string;
  viewed: boolean;
  user: {
    id: string;
  };
};

type CallHistoryItem = {
  id: string;
  status: "MISSED" | "COMPLETED" | "REJECTED" | "CANCELLED" | "ONGOING";
  startedAt: string;
  receiver: {
    id: string;
  } | null;
};

type NotificationItem = {
  id: string;
  isRead: boolean;
  type?: string;
};

type CommunityDirectoryItem = {
  groups: Array<{
    role: "ADMIN" | "MEMBER" | null;
    pendingRequestCount: number;
  }>;
};

type StandaloneGroupItem = {
  role: "ADMIN" | "MEMBER" | null;
  pendingRequestCount: number;
};

type FriendRequestsPayload = {
  incoming: Array<{ id: string }>;
};

type ActivityCounts = {
  chats: number;
  updates: number;
  communities: number;
  calls: number;
  friendRequests: number;
  notifications: number;
  profile: number;
  totalChatsTab: number;
  totalFeedTab: number;
};

type ActivityState = {
  counts: ActivityCounts;
  loading: boolean;
  refresh: () => Promise<void>;
};

type ActivityCountsResponse = {
  counts: ActivityCounts;
};

const DEFAULT_COUNTS: ActivityCounts = {
  chats: 0,
  updates: 0,
  communities: 0,
  calls: 0,
  friendRequests: 0,
  notifications: 0,
  profile: 0,
  totalChatsTab: 0,
  totalFeedTab: 0,
};

const ACTIVITY_REFRESH_MIN_INTERVAL_MS = 5000;
const CALLS_SEEN_KEY = "nb:calls:last-seen-at";
const NOTIFICATION_CENTER_TYPES = new Set(["FRIEND_REQUEST", "FRIEND_ACCEPTED", "FRIEND_REJECTED", "SYSTEM"]);
const ActivityContext = createContext<ActivityState | null>(null);

function areCountsEqual(left: ActivityCounts, right: ActivityCounts) {
  return (
    left.chats === right.chats &&
    left.updates === right.updates &&
    left.communities === right.communities &&
    left.calls === right.calls &&
    left.friendRequests === right.friendRequests &&
    left.notifications === right.notifications &&
    left.profile === right.profile &&
    left.totalChatsTab === right.totalChatsTab &&
    left.totalFeedTab === right.totalFeedTab
  );
}

function getLastSeenCallsAt() {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage.getItem(CALLS_SEEN_KEY);
}

function buildCounts(userId: string, snapshot: {
  chats: ChatSummary[];
  updates: UpdateFeedItem[];
  calls: CallHistoryItem[];
  friendRequests: Array<{ id: string }>;
  notifications: NotificationItem[];
  communities: CommunityDirectoryItem[];
  standaloneGroups: StandaloneGroupItem[];
}) {
  const lastSeenCallsAt = getLastSeenCallsAt();
  const chats = snapshot.chats.reduce((total, chat) => total + chat.unreadCount, 0);
  const communities =
    snapshot.communities.reduce(
      (total, community) =>
        total +
        community.groups.reduce(
          (groupTotal, group) => groupTotal + (group.role === "ADMIN" ? group.pendingRequestCount : 0),
          0,
        ),
      0,
    ) +
    snapshot.standaloneGroups.reduce(
      (total, group) => total + (group.role === "ADMIN" ? group.pendingRequestCount : 0),
      0,
    );
  const updates = new Set(
    snapshot.updates
      .filter((item) => item.user.id !== userId && !item.viewed)
      .map((item) => item.user.id),
  ).size;
  const calls = snapshot.calls.filter((call) => {
    if (call.status !== "MISSED" || call.receiver?.id !== userId) {
      return false;
    }

    if (!lastSeenCallsAt) {
      return true;
    }

    return new Date(call.startedAt).getTime() > new Date(lastSeenCallsAt).getTime();
  }).length;
  const friendRequests = snapshot.friendRequests.length;
  const notifications = snapshot.notifications.filter(
    (item) => !item.isRead && (!item.type || NOTIFICATION_CENTER_TYPES.has(item.type)),
  ).length;
  const totalChatsTab = chats + updates + communities + calls;

  return {
    chats,
    updates,
    communities,
    calls,
    friendRequests,
    notifications,
    profile: friendRequests > 0 ? 1 : 0,
    totalChatsTab,
    totalFeedTab: 0,
  } satisfies ActivityCounts;
}

function readCachedActivitySnapshot() {
  const chats = getApiResourceCache<{ items: ChatSummary[] }>("/chats");
  const updates = getApiResourceCache<{ items: UpdateFeedItem[] }>("/updates/feed?limit=200");
  const calls = getApiResourceCache<{ items: CallHistoryItem[] }>("/calls/history");
  const friendRequests = getApiResourceCache<FriendRequestsPayload>("/friends/requests");
  const notifications = getApiResourceCache<{ items: NotificationItem[] }>("/notifications?limit=100");
  const communities = getApiResourceCache<{ items: CommunityDirectoryItem[] }>("/communities?limit=200");
  const standaloneGroups = getApiResourceCache<{ items: StandaloneGroupItem[] }>("/communities/standalone-groups?limit=200");

  return {
    hasAnyCachedResource: Boolean(
      chats ||
        updates ||
        calls ||
        friendRequests ||
        notifications ||
        communities ||
        standaloneGroups
    ),
    chats: chats?.items ?? [],
    updates: updates?.items ?? [],
    calls: calls?.items ?? [],
    friendRequests: friendRequests?.incoming ?? [],
    notifications: notifications?.items ?? [],
    communities: communities?.items ?? [],
    standaloneGroups: standaloneGroups?.items ?? [],
  }
}

export function ActivityProvider({ children }: { children: React.ReactNode }) {
  const { authenticated, user } = useAuth();
  const { socket } = useRealtime();
  const { activeTab, chatsSubTab } = useAppShell();
  const [counts, setCounts] = useState<ActivityCounts>(DEFAULT_COUNTS);
  const [loading, setLoading] = useState(true);

  const applyCachedCounts = useCallback(() => {
    if (!authenticated || !user) {
      return false;
    }

    const cachedSnapshot = readCachedActivitySnapshot();
    if (cachedSnapshot.hasAnyCachedResource) {
      const nextCounts = buildCounts(user.id, cachedSnapshot);
      setCounts((current) => (areCountsEqual(current, nextCounts) ? current : nextCounts));
    }

    return cachedSnapshot.hasAnyCachedResource;
  }, [authenticated, user]);

  const refresh = useCallback(async (options: { background?: boolean } = {}) => {
    if (!authenticated || !user) {
      setCounts(DEFAULT_COUNTS);
      setLoading(false);
      return;
    }

    const hadCachedData = applyCachedCounts();
    if (!options.background) {
      setLoading(!hadCachedData);
    }

    try {
      const searchParams = new URLSearchParams();
      const lastSeenCallsAt = getLastSeenCallsAt();
      if (lastSeenCallsAt) {
        searchParams.set("callsSeenAfter", lastSeenCallsAt);
      }

      const query = searchParams.toString();
      const payload = await apiFetch<ActivityCountsResponse>(`/activity/counts${query ? `?${query}` : ""}`);
      setCounts((current) => (areCountsEqual(current, payload.counts) ? current : payload.counts));
    } catch {
      setCounts((current) => current);
    } finally {
      setLoading(false);
    }
  }, [applyCachedCounts, authenticated, user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (activeTab === "chats" && chatsSubTab === "calls" && typeof window !== "undefined") {
      window.localStorage.setItem(CALLS_SEEN_KEY, new Date().toISOString());
      applyCachedCounts();
    }
  }, [activeTab, applyCachedCounts, chatsSubTab]);

  useEffect(() => {
    if (!authenticated) {
      return;
    }

    const relevantPrefixes = [
      "/chats",
      "/updates/feed",
      "/calls/history",
      "/friends/requests",
      "/notifications",
      "/communities",
    ];

    return subscribeToApiResourceChanges((path) => {
      if (path !== null && !relevantPrefixes.some((prefix) => path.startsWith(prefix))) {
        return;
      }

      applyCachedCounts();
    });
  }, [applyCachedCounts, authenticated]);

  useEffect(() => {
    if (!socket) {
      return;
    }

    let networkRefreshTimer: number | null = null;
    let lastNetworkRefreshAt = 0;
    const scheduleNetworkRefresh = (delayMs = 2500) => {
      if (networkRefreshTimer) {
        clearTimeout(networkRefreshTimer);
      }

      const elapsed = Date.now() - lastNetworkRefreshAt;
      const minimumDelay =
        elapsed >= ACTIVITY_REFRESH_MIN_INTERVAL_MS
          ? delayMs
          : Math.max(delayMs, ACTIVITY_REFRESH_MIN_INTERVAL_MS - elapsed);

      networkRefreshTimer = window.setTimeout(() => {
        lastNetworkRefreshAt = Date.now();
        void refresh({ background: true });
      }, minimumDelay);
    };

    const handleMessageEvent = () => {
      applyCachedCounts();
      scheduleNetworkRefresh(2500);
    };
    const handleNetworkEvent = () => {
      applyCachedCounts();
      scheduleNetworkRefresh(4500);
    };
    const handleReconnectEvent = () => {
      applyCachedCounts();
      scheduleNetworkRefresh(1500);
    };

    socket.on("message_receive", handleMessageEvent);
    socket.on("message_send", handleMessageEvent);
    socket.on("message_read", handleMessageEvent);
    socket.on("notification_receive", handleMessageEvent);
    socket.on("friends_updated", handleNetworkEvent);
    socket.on("calling_system", handleNetworkEvent);
    socket.on("calling_system_update", handleNetworkEvent);
    socket.on("connect", handleReconnectEvent);

    return () => {
      if (networkRefreshTimer) {
        clearTimeout(networkRefreshTimer);
      }
      socket.off("message_receive", handleMessageEvent);
      socket.off("message_send", handleMessageEvent);
      socket.off("message_read", handleMessageEvent);
      socket.off("notification_receive", handleMessageEvent);
      socket.off("friends_updated", handleNetworkEvent);
      socket.off("calling_system", handleNetworkEvent);
      socket.off("calling_system_update", handleNetworkEvent);
      socket.off("connect", handleReconnectEvent);
    };
  }, [applyCachedCounts, refresh, socket]);

  useEffect(() => {
    if (!authenticated) {
      setCounts(DEFAULT_COUNTS);
      setLoading(false);
      return;
    }

    const handleFocus = () => {
      applyCachedCounts();
      void refresh({ background: true });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        handleFocus();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [applyCachedCounts, authenticated, refresh]);

  useEffect(() => {
    const badgeApi = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const appBadgeCount = counts.totalChatsTab + counts.totalFeedTab + counts.profile + counts.notifications;

    if (!authenticated) {
      void badgeApi.clearAppBadge?.().catch(() => undefined);
      return;
    }

    if (appBadgeCount > 0) {
      void badgeApi.setAppBadge?.(appBadgeCount).catch(() => undefined);
      return;
    }

    void badgeApi.clearAppBadge?.().catch(() => undefined);
  }, [authenticated, counts.notifications, counts.profile, counts.totalChatsTab, counts.totalFeedTab]);

  const value = useMemo(
    () => ({
      counts,
      loading,
      refresh,
    }),
    [counts, loading, refresh],
  );

  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}

export function useActivity() {
  const value = useContext(ActivityContext);
  if (!value) {
    throw new Error("useActivity must be used within ActivityProvider.");
  }

  return value;
}
