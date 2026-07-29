"use client";

import { mutateApiResourceCache } from "@/hooks/use-api-resource";
import { markFriendRequestNotificationsReadInCache } from "@/lib/realtime/cache-sync";
import {
  readOfflineLocalQueue,
  writeOfflineLocalQueue,
} from "@/lib/offline/local-queue";
import type { VerificationApplicantType, VerificationStatus } from "./verification-badge";

export type CachedFriend = {
  id: string;
  username: string;
  accountType?: VerificationApplicantType | null;
  verificationStatus?: VerificationStatus;
  verifiedCredentialSummary?: string | null;
  profilePictureUrl: string | null;
  isOnline: boolean;
};

export type CachedFriendRequest = {
  id: string;
  requester: {
    id: string;
    username: string;
    accountType?: VerificationApplicantType | null;
    verificationStatus?: VerificationStatus;
    verifiedCredentialSummary?: string | null;
    profilePictureUrl: string | null;
  };
  createdAt: string;
};

export type QueuedFriendAction =
  | {
      id: string;
      type: "accept";
      requestId: string;
      userId: string;
      friend: CachedFriend;
      queuedAt: string;
    }
  | {
      id: string;
      type: "reject";
      requestId: string;
      userId: string;
      queuedAt: string;
    }
  | {
      id: string;
      type: "remove";
      userId: string;
      queuedAt: string;
    };

type CachedFriendsList = {
  items: CachedFriend[];
  meta?: Record<string, unknown>;
};

type CachedFriendRequests = {
  incoming: CachedFriendRequest[];
  outgoing?: Array<Record<string, unknown>>;
  meta?: Record<string, unknown>;
};

export function readQueuedFriendActions() {
  return readOfflineLocalQueue<QueuedFriendAction>("friendActions");
}

function writeQueuedFriendActions(actions: QueuedFriendAction[]) {
  writeOfflineLocalQueue("friendActions", actions);
}

export function enqueueQueuedFriendAction(action: QueuedFriendAction) {
  const current = readQueuedFriendActions().filter((entry) => entry.id !== action.id);
  current.push(action);
  writeQueuedFriendActions(current);
}

export function removeQueuedFriendAction(actionId: string) {
  writeQueuedFriendActions(readQueuedFriendActions().filter((entry) => entry.id !== actionId));
}

export function applyAcceptedFriendRequestToCaches(request: CachedFriendRequest) {
  markFriendRequestNotificationsReadInCache(request.id);

  mutateApiResourceCache<CachedFriendRequests>("/friends/requests", (current) =>
    current
      ? {
          ...current,
          incoming: current.incoming.filter((entry) => entry.id !== request.id),
        }
      : current,
  );

  mutateApiResourceCache<CachedFriendsList>("/friends/list", (current) => {
    const items = current?.items ?? [];
    const nextFriend: CachedFriend = {
      id: request.requester.id,
      username: request.requester.username,
      accountType: request.requester.accountType,
      verificationStatus: request.requester.verificationStatus,
      verifiedCredentialSummary: request.requester.verifiedCredentialSummary,
      profilePictureUrl: request.requester.profilePictureUrl,
      isOnline: false,
    };

    return {
      ...(current ?? {}),
      items: [nextFriend, ...items.filter((entry) => entry.id !== nextFriend.id)],
    };
  });
}

export function applyRejectedFriendRequestToCaches(requestId: string) {
  markFriendRequestNotificationsReadInCache(requestId);

  mutateApiResourceCache<CachedFriendRequests>("/friends/requests", (current) =>
    current
      ? {
          ...current,
          incoming: current.incoming.filter((entry) => entry.id !== requestId),
        }
      : current,
  );
}

export function applyRemovedFriendToCaches(userId: string) {
  mutateApiResourceCache<CachedFriendsList>("/friends/list", (current) =>
    current
      ? {
          ...current,
          items: current.items.filter((friend) => friend.id !== userId),
        }
      : current,
  );
}
