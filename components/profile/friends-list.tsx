"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Search, MessageCircle, MoreHorizontal } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ApiError, apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { mutateApiResourceCache, useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useRealtime } from "@/components/providers/realtime-provider"
import { useActivity } from "@/components/providers/activity-provider"
import { applyRemovedFriendToCaches, enqueueQueuedFriendAction } from "./friend-local-store"
import { VerificationBadge, type VerificationApplicantType, type VerificationStatus } from "./verification-badge"

interface Friend {
  id: string
  username: string
  accountType?: VerificationApplicantType | null
  verificationStatus?: VerificationStatus
  verifiedCredentialSummary?: string | null
  profilePictureUrl: string | null
  isOnline: boolean
}

type ChatSummary = {
  id: string
  type: "PRIVATE" | "GROUP" | "COMMUNITY"
  name: string
  unreadCount: number
  pinned: boolean
  muted: boolean
  lastActivityAt: string | null
  preview: {
    text: string
    senderLabel: string | null
  }
  lastMessage: {
    id: string
    type: "TEXT" | "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT" | "SYSTEM"
    content: string | null
    metadata: Record<string, unknown>
    senderId: string
    sender: {
      username: string
    }
    createdAt: string
    isDeleted: boolean
    readsCount: number
    deliveryStatus: "sent" | "delivered" | "read" | null
  } | null
  members: Array<{
    userId: string
    user: {
      username: string
      profilePictureUrl: string | null
      isOnline: boolean
    }
  }>
}

type FriendsListProps = {
  searchQuery?: string
  hideSearch?: boolean
}

export function FriendsList({ searchQuery, hideSearch = false }: FriendsListProps) {
  const { openChat, openUserPreview } = useAppShell()
  const { socket, connected } = useRealtime()
  const { refresh: refreshActivity } = useActivity()
  const [internalSearchQuery, setInternalSearchQuery] = useState("")
  const { data, error, loading, refresh, hasCachedData, setData } = useApiResource<{ items: Friend[] }>("/friends/list")
  const friends = data?.items ?? []
  const effectiveSearchQuery = (searchQuery ?? internalSearchQuery).trim().toLowerCase()

  const filteredFriends = friends.filter((friend) =>
    friend.username.toLowerCase().includes(effectiveSearchQuery),
  )

  async function handleUnfriend(userId: string) {
    applyRemovedFriendToCaches(userId)

    try {
      await apiFetch("/friends/remove", {
        method: "DELETE",
        body: { userId },
      })
      await refreshActivity()
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        enqueueQueuedFriendAction({
          id: `friend-remove:${userId}`,
          type: "remove",
          userId,
          queuedAt: new Date().toISOString(),
        })
        toast("Friend removal queued. It will sync when the connection comes back.")
        return
      }

      await refresh()
      toast.error(getUserFacingErrorMessage(error, "Unable to remove friend."))
    }
  }

  async function handleStartChat(userId: string) {
    const payload = await apiFetch<{ chat: ChatSummary }>("/chats/create", {
      method: "POST",
      body: {
        type: "PRIVATE",
        memberIds: [userId],
      },
    })
    mutateApiResourceCache<{ items: ChatSummary[] }>("/chats", (current) => {
      const items = current?.items ?? []
      const withoutDuplicate = items.filter((chat) => chat.id !== payload.chat.id)
      return {
        items: [payload.chat, ...withoutDuplicate],
      }
    })
    openChat({ chatId: payload.chat.id })
  }

  useEffect(() => {
    if (!socket) {
      return
    }

    const handleFriendsUpdated = () => {
      void refresh()
    }
    const handlePresence = ({ userId, online }: { userId: string; online: boolean }) => {
      setData((current) =>
        current
          ? (() => {
              let changed = false
              const items = current.items.map((friend) => {
                if (friend.id !== userId || friend.isOnline === online) {
                  return friend
                }

                changed = true
                return {
                  ...friend,
                  isOnline: online,
                }
              })

              return changed ? { ...current, items } : current
            })()
          : current,
      )
    }
    const handleUserOnline = ({ userId }: { userId: string }) => handlePresence({ userId, online: true })
    const handleUserOffline = ({ userId }: { userId: string }) => handlePresence({ userId, online: false })
    const handlePresenceState = (payload: { users?: Array<{ userId: string; online: boolean }> }) => {
      payload.users?.forEach(handlePresence)
    }

    socket.on("friends_updated", handleFriendsUpdated)
    socket.on("connect", handleFriendsUpdated)
    socket.on("user_online", handleUserOnline)
    socket.on("user_offline", handleUserOffline)
    socket.on("presence_state", handlePresenceState)

    return () => {
      socket.off("friends_updated", handleFriendsUpdated)
      socket.off("connect", handleFriendsUpdated)
      socket.off("user_online", handleUserOnline)
      socket.off("user_offline", handleUserOffline)
      socket.off("presence_state", handlePresenceState)
    }
  }, [refresh, setData, socket])

  return (
    <div className="flex-1 overflow-y-auto">
      {!hideSearch && (
        <div className="sticky top-0 border-b bg-background p-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search friends..."
              value={internalSearchQuery}
              onChange={(event) => setInternalSearchQuery(event.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      )}

      <div className="px-4 py-2 text-sm text-muted-foreground">
        {loading && !hasCachedData ? "Loading friends..." : `${filteredFriends.length} friends`}
      </div>

      {!loading && error && filteredFriends.length === 0 && !hasCachedData && (
        <div className="px-4 py-6 text-center">
          <div className="text-sm font-medium text-foreground">Unable to load friends</div>
          <div className="mt-1 text-sm text-muted-foreground">
            {error.status === 0
              ? "No saved friends are available on this device yet. Open your friends list once while online so it stays available offline."
              : getUserFacingErrorMessage(error, "Friends are unavailable right now.")}
          </div>
          <Button className="mt-4" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {filteredFriends.map((friend) => (
        <div key={friend.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
          <button className="relative" onClick={() => openUserPreview(friend.id)}>
            <Avatar className="h-12 w-12">
              <AvatarImage src={friend.profilePictureUrl ?? undefined} />
              <AvatarFallback>{friend.username.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            {connected && friend.isOnline && (
              <div className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background bg-green-500" />
            )}
          </button>

          <button className="min-w-0 flex-1 text-left" onClick={() => openUserPreview(friend.id)}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h4 className="truncate font-medium">@{friend.username}</h4>
              {friend.verificationStatus && friend.verificationStatus !== "UNVERIFIED" && (
                <VerificationBadge status={friend.verificationStatus} summary={friend.verifiedCredentialSummary} compact />
              )}
            </div>
            <p className="truncate text-sm text-muted-foreground">
              {connected && friend.isOnline ? "Online" : "Offline"}
            </p>
          </button>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => void handleStartChat(friend.id)}>
              <MessageCircle className="h-5 w-5" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9">
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => openUserPreview(friend.id)}>View Profile</DropdownMenuItem>
                <DropdownMenuItem onClick={() => toast("Notifications for this friend are muted on this device.")}>
                  Mute Notifications
                </DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onClick={() => void handleUnfriend(friend.id)}>
                  Unfriend
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      ))}
    </div>
  )
}
