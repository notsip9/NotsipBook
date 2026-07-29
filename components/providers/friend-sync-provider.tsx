"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { useRealtime } from "@/components/providers/realtime-provider";
import { ApiError, apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { hydrateOfflineLocalQueues } from "@/lib/offline/local-queue";
import { readQueuedFriendActions, removeQueuedFriendAction } from "@/components/profile/friend-local-store";

export function FriendSyncProvider({ children }: { children: React.ReactNode }) {
  const { authenticated } = useAuth();
  const { connected } = useRealtime();
  const flushingRef = useRef(false);

  const flushQueuedFriendActions = useCallback(async () => {
    if (!authenticated || !connected || flushingRef.current) {
      return;
    }

    await hydrateOfflineLocalQueues();
    const queuedActions = readQueuedFriendActions();
    if (queuedActions.length === 0) {
      return;
    }

    flushingRef.current = true;
    try {
      for (const action of queuedActions) {
        try {
          if (action.type === "accept") {
            await apiFetch("/friends/accept", {
              method: "POST",
              body: { requestId: action.requestId },
            });
          } else if (action.type === "reject") {
            await apiFetch("/friends/reject", {
              method: "POST",
              body: { requestId: action.requestId },
            });
          } else {
            await apiFetch("/friends/remove", {
              method: "DELETE",
              body: { userId: action.userId },
            });
          }

          removeQueuedFriendAction(action.id);
        } catch (error) {
          if (error instanceof ApiError && error.status === 0) {
            return;
          }

          removeQueuedFriendAction(action.id);
          toast.error(getUserFacingErrorMessage(error, "A queued friendship action could not be completed."));
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [authenticated, connected]);

  useEffect(() => {
    void flushQueuedFriendActions();
  }, [flushQueuedFriendActions]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleOnline = () => {
      void flushQueuedFriendActions();
    };

    const handleFocus = () => {
      void flushQueuedFriendActions();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleFocus);
    };
  }, [flushQueuedFriendActions]);

  return children;
}
