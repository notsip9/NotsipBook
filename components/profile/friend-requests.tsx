"use client"

import { useEffect } from "react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Check, X } from "lucide-react"
import { ApiError, apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useRealtime } from "@/components/providers/realtime-provider"
import { useActivity } from "@/components/providers/activity-provider"
import {
  applyAcceptedFriendRequestToCaches,
  applyRejectedFriendRequestToCaches,
  enqueueQueuedFriendAction,
} from "./friend-local-store"
import { VerificationBadge, type VerificationApplicantType, type VerificationStatus } from "./verification-badge"

interface FriendRequest {
  id: string
  requester: {
    id: string
    username: string
    accountType?: VerificationApplicantType | null
    verificationStatus?: VerificationStatus
    verifiedCredentialSummary?: string | null
    profilePictureUrl: string | null
  }
  createdAt: string
}

type FriendRequestsProps = {
  searchQuery?: string
}

export function FriendRequests({ searchQuery = "" }: FriendRequestsProps) {
  const { openUserPreview } = useAppShell()
  const { socket } = useRealtime()
  const { refresh: refreshActivity } = useActivity()
  const { data, error, loading, refresh, hasCachedData } = useApiResource<{ incoming: FriendRequest[] }>("/friends/requests")
  const requests = data?.incoming ?? []
  const normalizedSearchQuery = searchQuery.trim().toLowerCase()
  const filteredRequests = requests.filter(
    (request) => request.requester.username.toLowerCase().includes(normalizedSearchQuery),
  )

  async function handleAccept(requestId: string) {
    const requestEntry = requests.find((request) => request.id === requestId)
    if (!requestEntry) {
      return
    }

    applyAcceptedFriendRequestToCaches(requestEntry)

    try {
      await apiFetch("/friends/accept", {
        method: "POST",
        body: { requestId },
      })
      await refreshActivity()
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        enqueueQueuedFriendAction({
          id: `friend-accept:${requestId}`,
          type: "accept",
          requestId,
          userId: requestEntry.requester.id,
          friend: {
            id: requestEntry.requester.id,
            username: requestEntry.requester.username,
            accountType: requestEntry.requester.accountType,
            verificationStatus: requestEntry.requester.verificationStatus,
            verifiedCredentialSummary: requestEntry.requester.verifiedCredentialSummary,
            profilePictureUrl: requestEntry.requester.profilePictureUrl,
            isOnline: false,
          },
          queuedAt: new Date().toISOString(),
        })
        toast("Friend acceptance queued. It will sync when the connection comes back.")
        return
      }

      await refresh()
      toast.error(getUserFacingErrorMessage(error, "Unable to accept request."))
    }
  }

  async function handleDecline(requestId: string) {
    const requestEntry = requests.find((request) => request.id === requestId)
    if (!requestEntry) {
      return
    }

    applyRejectedFriendRequestToCaches(requestId)

    try {
      await apiFetch("/friends/reject", {
        method: "POST",
        body: { requestId },
      })
      await refreshActivity()
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        enqueueQueuedFriendAction({
          id: `friend-reject:${requestId}`,
          type: "reject",
          requestId,
          userId: requestEntry.requester.id,
          queuedAt: new Date().toISOString(),
        })
        toast("Friend rejection queued. It will sync when the connection comes back.")
        return
      }

      await refresh()
      toast.error(getUserFacingErrorMessage(error, "Unable to decline request."))
    }
  }

  useEffect(() => {
    if (!socket) {
      return
    }

    const handleFriendsUpdated = () => {
      void refresh()
    }

    socket.on("friends_updated", handleFriendsUpdated)
    socket.on("notification_receive", handleFriendsUpdated)
    socket.on("connect", handleFriendsUpdated)

    return () => {
      socket.off("friends_updated", handleFriendsUpdated)
      socket.off("notification_receive", handleFriendsUpdated)
      socket.off("connect", handleFriendsUpdated)
    }
  }, [refresh, socket])

  if (loading && filteredRequests.length === 0 && !hasCachedData) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm text-muted-foreground">Loading friend requests...</p>
      </div>
    )
  }

  if (!loading && error && filteredRequests.length === 0 && !hasCachedData) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <h3 className="font-semibold mb-1">Unable to load requests</h3>
        <p className="text-sm text-muted-foreground">
          {error.status === 0
            ? "No saved friend requests are available on this device yet. Open this screen once while online so pending requests stay available offline."
            : getUserFacingErrorMessage(error, "Friend requests are unavailable right now.")}
        </p>
        <Button className="mt-4" onClick={() => void refresh()}>
          Retry
        </Button>
      </div>
    )
  }

  if (!loading && filteredRequests.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
          <Check className="h-8 w-8 text-muted-foreground" />
        </div>
        <h3 className="font-semibold mb-1">All caught up!</h3>
        <p className="text-sm text-muted-foreground">No pending friend requests</p>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="px-4 py-3 border-b">
        <h3 className="font-semibold">{loading ? "Loading..." : `${filteredRequests.length} Friend Requests`}</h3>
      </div>

      {filteredRequests.map((request) => (
        <div key={request.id} className="flex items-start gap-3 px-4 py-4 border-b">
          <button onClick={() => openUserPreview(request.requester.id)}>
            <Avatar className="h-14 w-14">
              <AvatarImage src={request.requester.profilePictureUrl ?? undefined} />
              <AvatarFallback>{request.requester.username.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between mb-1">
              <button className="text-left" onClick={() => openUserPreview(request.requester.id)}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h4 className="truncate font-semibold">@{request.requester.username}</h4>
                  {request.requester.verificationStatus && request.requester.verificationStatus !== "UNVERIFIED" && (
                    <VerificationBadge
                      status={request.requester.verificationStatus}
                      summary={request.requester.verifiedCredentialSummary}
                      compact
                    />
                  )}
                </div>
                <p className="text-sm text-muted-foreground">Wants to connect</p>
              </button>
              <span className="text-xs text-muted-foreground">
                {new Date(request.createdAt).toLocaleDateString()}
              </span>
            </div>

            <div className="flex gap-2">
              <Button size="sm" className="flex-1 h-9" onClick={() => void handleAccept(request.id)}>
                <Check className="h-4 w-4 mr-1" />
                Accept
              </Button>
              <Button size="sm" variant="outline" className="flex-1 h-9" onClick={() => void handleDecline(request.id)}>
                <X className="h-4 w-4 mr-1" />
                Decline
              </Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
