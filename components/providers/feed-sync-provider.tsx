"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { ApiError, apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { hydrateOfflineLocalQueues } from "@/lib/offline/local-queue";
import {
  applySyncedFeedLikeResult,
  readQueuedFeedLikeActions,
  removeQueuedFeedLikeAction,
} from "@/lib/social/engagement-queue";

type SyncedPostPayload = {
  post: {
    id: string;
    liked: boolean;
    likesCount: number;
  };
};

type SyncedReelPayload = {
  reel: {
    id: string;
    liked: boolean;
    likesCount: number;
  };
};

export function FeedSyncProvider({ children }: { children: React.ReactNode }) {
  const { authenticated } = useAuth();
  const flushingRef = useRef(false);

  const flushQueuedFeedLikes = useCallback(async () => {
    if (!authenticated || flushingRef.current) {
      return;
    }

    await hydrateOfflineLocalQueues();
    const queuedActions = readQueuedFeedLikeActions();
    if (queuedActions.length === 0) {
      return;
    }

    flushingRef.current = true;
    try {
      for (const action of queuedActions) {
        if (action.toggleCount % 2 === 0) {
          removeQueuedFeedLikeAction(action.key);
          continue;
        }

        try {
          if (action.entity === "post") {
            const payload = await apiFetch<SyncedPostPayload>(`/posts/${action.id}/like`, {
              method: "POST",
            });
            applySyncedFeedLikeResult("post", payload.post);
          } else {
            const payload = await apiFetch<SyncedReelPayload>(`/reels/${action.id}/like`, {
              method: "POST",
            });
            applySyncedFeedLikeResult("reel", payload.reel);
          }

          removeQueuedFeedLikeAction(action.key);
        } catch (error) {
          if (error instanceof ApiError && error.status === 0) {
            return;
          }

          removeQueuedFeedLikeAction(action.key);
          toast.error(getUserFacingErrorMessage(error, "A queued feed action could not be completed."));
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [authenticated]);

  useEffect(() => {
    void flushQueuedFeedLikes();
  }, [flushQueuedFeedLikes]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleOnline = () => {
      void flushQueuedFeedLikes();
    };

    const handleFocus = () => {
      void flushQueuedFeedLikes();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleFocus);
    };
  }, [flushQueuedFeedLikes]);

  return children;
}
