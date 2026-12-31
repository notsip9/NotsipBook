"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, apiFetch, clearStoredAuthTokens, getStoredRefreshToken, refreshApiSession } from "@/lib/api/client";
import { isEmbeddedTokenAuthEnabled } from "@/lib/api/runtime";
import { clearMediaAccessToken, setMediaAccessToken } from "@/lib/api/media-access";
import {
  clearApiResourceCache,
  hydrateApiResourceCache,
  setApiResourceCacheScope,
} from "@/hooks/use-api-resource";
import {
  clearChatLocalStore,
  hydrateChatLocalStore,
  setChatLocalStoreScope,
} from "@/components/chats/chat-local-store";
import { clearClientUiStorage, dispatchClientStateReset } from "@/lib/client-state";
import { clearOfflineOutboxForUser } from "@/lib/offline/outbox";
import {
  clearOfflineLocalQueues,
  hydrateOfflineLocalQueues,
  setOfflineLocalQueueScope,
} from "@/lib/offline/local-queue";

export type AuthUser = {
  id: string;
  username: string;
  email: string;
  accountType: "CLINICIAN" | "STUDENT" | "INSTITUTION" | "INSTITUTION_STAFF" | "HEALTH_WORKER" | "OTHER" | null;
  verificationStatus: "UNVERIFIED" | "PENDING" | "NEEDS_MORE_INFO" | "APPROVED" | "REJECTED" | "REVOKED";
  verifiedAt: string | null;
  verifiedCredentialSummary: string | null;
  bio: string | null;
  profilePictureUrl: string | null;
  coverPhotoUrl: string | null;
  dateOfBirth: string | null;
  themePreference: "LIGHT" | "DARK" | "SYSTEM";
  privacySettings: Record<string, unknown>;
  notificationPreferences: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  lastActive: string | null;
  lastLogin: string | null;
  isOnline: boolean;
  role: "USER" | "AGENT" | "EMPLOYEE" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  statusReason: string | null;
  suspendedUntil: string | null;
};

export type AuthStats = {
  friends: number;
  followers: number;
  following: number;
  posts: number;
  reels: number;
};

export type RuntimeConfig = {
  webrtcIceServers: RTCIceServer[];
  mediaAccess: {
    token: string;
    expiresAt: string | null;
  } | null;
};

type SessionPayload = {
  authenticated: boolean;
  user: AuthUser | null;
  stats: AuthStats | null;
  runtime: RuntimeConfig;
};

type AuthState = {
  user: AuthUser | null;
  stats: AuthStats | null;
  runtimeConfig: RuntimeConfig;
  loading: boolean;
  sessionResolved: boolean;
  authenticated: boolean;
  refresh: () => Promise<void>;
  applySession: (input: {
    user: AuthUser | null;
    stats?: AuthStats | null;
    runtimeConfig?: RuntimeConfig;
  }) => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);
const SESSION_SNAPSHOT_KEY = "nb:session-snapshot:v1";
const SESSION_REFRESH_INTERVAL_MS = 15 * 60_000;
const EMPTY_RUNTIME_CONFIG: RuntimeConfig = {
  webrtcIceServers: [],
  mediaAccess: null,
};

type PersistedSessionSnapshot = {
  user: AuthUser | null;
  stats: AuthStats | null;
  runtimeConfig: RuntimeConfig;
  savedAt: number;
};

function readPersistedSessionSnapshot() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(SESSION_SNAPSHOT_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as PersistedSessionSnapshot;
    if (!parsed || typeof parsed.savedAt !== "number") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function writePersistedSessionSnapshot(snapshot: Omit<PersistedSessionSnapshot, "savedAt">) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      SESSION_SNAPSHOT_KEY,
      JSON.stringify({
        ...snapshot,
        savedAt: Date.now(),
      } satisfies PersistedSessionSnapshot),
    );
  } catch {
    // Ignore local persistence failures and keep the in-memory state.
  }
}

function clearPersistedSessionSnapshot() {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(SESSION_SNAPSHOT_KEY);
}

function clearClientUiState() {
  clearApiResourceCache();
  clearChatLocalStore();
  clearOfflineLocalQueues();
  clearClientUiStorage();
  dispatchClientStateReset();
}

function clearClientAuthState() {
  clearClientUiState();
  clearPersistedSessionSnapshot();
  clearMediaAccessToken();
  clearStoredAuthTokens();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [stats, setStats] = useState<AuthStats | null>(null);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig>(EMPTY_RUNTIME_CONFIG);
  const [loading, setLoading] = useState(false);
  const [sessionResolved, setSessionResolved] = useState(false);
  const [snapshotHydrated, setSnapshotHydrated] = useState(false);
  const userRef = useRef<AuthUser | null>(null);
  const statsRef = useRef<AuthStats | null>(null);
  const runtimeConfigRef = useRef<RuntimeConfig>(EMPTY_RUNTIME_CONFIG);

  useEffect(() => {
    const snapshot = readPersistedSessionSnapshot();
    setApiResourceCacheScope(snapshot?.user?.id ?? null);
    setChatLocalStoreScope(snapshot?.user?.id ?? null);
    setOfflineLocalQueueScope(snapshot?.user?.id ?? null);

    void Promise.all([
      hydrateApiResourceCache(),
      hydrateChatLocalStore(),
      hydrateOfflineLocalQueues(),
    ]).finally(() => {
      if (snapshot) {
        userRef.current = snapshot.user;
        statsRef.current = snapshot.stats;
        runtimeConfigRef.current = snapshot.runtimeConfig;
        setUser(snapshot.user);
        setStats(snapshot.stats);
        setRuntimeConfig(snapshot.runtimeConfig);
      }

      setSnapshotHydrated(true);
    });
  }, []);

  const applySession = useCallback((input: {
    user: AuthUser | null;
    stats?: AuthStats | null;
    runtimeConfig?: RuntimeConfig;
  }) => {
    const previousUserId = userRef.current?.id ?? null;
    const nextRuntimeConfig = input.runtimeConfig ?? runtimeConfigRef.current;
    const nextStats = input.stats === undefined ? statsRef.current : input.stats;

    if (input.user && previousUserId !== input.user.id) {
      clearClientUiState();
    }

    setApiResourceCacheScope(input.user?.id ?? null);
    setChatLocalStoreScope(input.user?.id ?? null);
    setOfflineLocalQueueScope(input.user?.id ?? null);

    userRef.current = input.user;
    statsRef.current = nextStats ?? null;
    runtimeConfigRef.current = nextRuntimeConfig;
    setRuntimeConfig(nextRuntimeConfig);
    setUser(input.user);
    setStats(nextStats ?? null);

    if (input.user) {
      writePersistedSessionSnapshot({
        user: input.user,
        stats: nextStats ?? null,
        runtimeConfig: nextRuntimeConfig,
      });
      return;
    }

    clearClientAuthState();
  }, []);

  const refresh = useCallback(async () => {
    const refreshStartedForUserId = userRef.current?.id ?? null;
    const fallbackSnapshot = readPersistedSessionSnapshot();
    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;

    if (isOffline && fallbackSnapshot?.user) {
      applySession({
        user: fallbackSnapshot.user,
        stats: fallbackSnapshot.stats,
        runtimeConfig: fallbackSnapshot.runtimeConfig,
      });
      setLoading(false);
      setSessionResolved(true);
      return;
    }

    try {
      let payload = await apiFetch<SessionPayload>("/auth/session");
      // Token-auth clients keep the refresh token in local storage instead of a
      // cookie, so the server cannot rotate it inside GET /auth/session. Refresh
      // explicitly and retry once before treating the session as signed out.
      if (
        !payload.authenticated &&
        isEmbeddedTokenAuthEnabled() &&
        getStoredRefreshToken()
      ) {
        const refreshOutcome = await refreshApiSession();
        if (refreshOutcome === "ok") {
          payload = await apiFetch<SessionPayload>("/auth/session");
        } else if (refreshOutcome === "unavailable") {
          throw new ApiError(
            "Connection unavailable right now. Saved content on this device is still available.",
            0,
          );
        }
      }
      if (!payload.authenticated) {
        const currentUserId = userRef.current?.id ?? null;
        if (currentUserId && refreshStartedForUserId !== currentUserId) {
          return;
        }

        applySession({
          user: null,
          stats: null,
          runtimeConfig: payload.runtime,
        });
        return;
      }

      const currentUserId = userRef.current?.id ?? null;
      if (refreshStartedForUserId && !currentUserId) {
        return;
      }

      applySession({
        user: payload.user,
        stats: payload.stats,
        runtimeConfig: payload.runtime,
      });
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        const currentUserId = userRef.current?.id ?? null;
        if (currentUserId && refreshStartedForUserId !== currentUserId) {
          return;
        }

        applySession({
          user: null,
          stats: null,
        });
        return;
      }

      const latestSnapshot = readPersistedSessionSnapshot() ?? fallbackSnapshot;
      if (latestSnapshot?.user) {
        applySession({
          user: latestSnapshot.user,
          stats: latestSnapshot.stats,
          runtimeConfig: latestSnapshot.runtimeConfig,
        });
      } else {
        applySession({
          user: null,
          stats: null,
        });
      }
    } finally {
      setLoading(false);
      setSessionResolved(true);
    }
  }, [applySession]);

  useEffect(() => {
    setApiResourceCacheScope(user?.id ?? null);
    setChatLocalStoreScope(user?.id ?? null);
    setOfflineLocalQueueScope(user?.id ?? null);
  }, [user?.id]);

  async function logout() {
    const previousUserId = user?.id ?? null;
    try {
      await apiFetch("/auth/logout", {
        method: "POST",
      });
    } catch {
      // Local logout should still complete if the server is unreachable.
    }
    if (previousUserId) {
      await clearOfflineOutboxForUser(previousUserId).catch(() => undefined);
    }
    applySession({
      user: null,
      stats: null,
    });
    router.push("/login");
    router.refresh();
  }

  useEffect(() => {
    if (!snapshotHydrated) {
      return;
    }
    void refresh();
  }, [refresh, snapshotHydrated]);

  useEffect(() => {
    if (!user) {
      return;
    }

    const refreshQuietly = () => {
      void refresh().catch(() => undefined);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshQuietly();
      }
    };

    const handleOnline = () => {
      refreshQuietly();
    };

    window.addEventListener("focus", refreshQuietly);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    const interval = window.setInterval(refreshQuietly, SESSION_REFRESH_INTERVAL_MS);

    return () => {
      window.removeEventListener("focus", refreshQuietly);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(interval);
    };
  }, [refresh, user]);

  useEffect(() => {
    if (runtimeConfig.mediaAccess?.token) {
      setMediaAccessToken(runtimeConfig.mediaAccess.token, runtimeConfig.mediaAccess.expiresAt ?? null);
      return;
    }

    clearMediaAccessToken();
  }, [runtimeConfig.mediaAccess?.expiresAt, runtimeConfig.mediaAccess?.token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        stats,
        runtimeConfig,
        loading,
        sessionResolved,
        authenticated: Boolean(user),
        refresh,
        applySession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within AuthProvider.");
  }

  return value;
}
