"use client"

import { useDeferredValue, useEffect, useState } from "react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Search, UserPlus, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useRealtime } from "@/components/providers/realtime-provider"
import { useActivity } from "@/components/providers/activity-provider"
import { VerificationBadge, type VerificationApplicantType, type VerificationStatus } from "./verification-badge"

interface SuggestedUser {
  id: string
  username: string
  accountType?: VerificationApplicantType | null
  verificationStatus?: VerificationStatus
  verifiedCredentialSummary?: string | null
  profilePictureUrl: string | null
  mutualFriends: number
  reason: string
}

type DiscoverProps = {
  searchQuery?: string
  hideSearch?: boolean
}

export function Discover({ searchQuery, hideSearch = false }: DiscoverProps) {
  const { openUserPreview } = useAppShell()
  const { socket } = useRealtime()
  const { refresh: refreshActivity } = useActivity()
  const [internalSearchQuery, setInternalSearchQuery] = useState("")
  const [requestingIds, setRequestingIds] = useState<Set<string>>(new Set())
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set())
  const effectiveSearchQuery = searchQuery ?? internalSearchQuery
  const deferredSearchQuery = useDeferredValue(effectiveSearchQuery.trim())
  const suggestionsPath = deferredSearchQuery
    ? `/friends/suggestions?limit=24&q=${encodeURIComponent(deferredSearchQuery)}`
    : "/friends/suggestions?limit=24"
  const { data, error, loading, refresh, setData } = useApiResource<{ items: SuggestedUser[] }>(suggestionsPath)
  const suggestions = data?.items ?? []

  const filteredSuggestions = suggestions.filter(
    (user) =>
      !hiddenIds.has(user.id) &&
      user.username.toLowerCase().includes(effectiveSearchQuery.toLowerCase()),
  )

  async function handleAddFriend(id: string) {
    setRequestingIds((current) => new Set(current).add(id))
    setData((current) =>
      current
        ? {
            ...current,
            items: current.items.filter((user) => user.id !== id),
          }
        : current,
    )

    try {
      await apiFetch("/friends/request", {
        method: "POST",
        body: { receiverId: id },
      })
      await refreshActivity()
      setHiddenIds((current) => new Set(current).add(id))
    } catch (error) {
      setRequestingIds((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
      await refresh()
      toast.error(getUserFacingErrorMessage(error, "Unable to send friend request."))
      return
    }

    setRequestingIds((current) => {
      const next = new Set(current)
      next.delete(id)
      return next
    })
  }

  function handleRemove(id: string) {
    setHiddenIds((current) => new Set(current).add(id))
  }

  useEffect(() => {
    if (!socket) {
      return
    }

    const handleFriendsUpdated = () => {
      void refresh()
    }

    socket.on("friends_updated", handleFriendsUpdated)
    socket.on("connect", handleFriendsUpdated)

    return () => {
      socket.off("friends_updated", handleFriendsUpdated)
      socket.off("connect", handleFriendsUpdated)
    }
  }, [refresh, socket])

  return (
    <div className="flex-1 overflow-y-auto">
      {!hideSearch && (
        <div className="sticky top-0 bg-background p-3 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search people..."
              value={internalSearchQuery}
              onChange={(event) => setInternalSearchQuery(event.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      )}

      <div className="px-4 py-3">
        <h3 className="font-semibold">People you may know</h3>
        <p className="text-sm text-muted-foreground">Based on your network graph</p>
      </div>

      <div className="grid grid-cols-2 gap-3 px-4 pb-4">
        {loading && filteredSuggestions.length === 0 && (
          <div className="col-span-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            Loading suggestions...
          </div>
        )}
        {!loading && error && filteredSuggestions.length === 0 && (
          <div className="col-span-2 rounded-xl border bg-card p-4 text-sm">
            <div className="font-medium text-foreground">Unable to load suggestions</div>
            <div className="mt-1 text-muted-foreground">
              {getUserFacingErrorMessage(error, "Suggestions are unavailable right now.")}
            </div>
            <Button size="sm" className="mt-3" onClick={() => void refresh()}>
              Retry
            </Button>
          </div>
        )}
        {filteredSuggestions.map((user) => (
          <div key={user.id} className="relative rounded-xl border bg-card p-4 text-center">
            <button
              className="absolute top-2 right-2 h-6 w-6 rounded-full bg-muted flex items-center justify-center hover:bg-muted-foreground/20"
              onClick={() => handleRemove(user.id)}
            >
              <X className="h-3 w-3" />
            </button>

            <button className="w-full" onClick={() => openUserPreview(user.id)}>
              <Avatar className="mx-auto mb-2 h-16 w-16">
                <AvatarImage src={user.profilePictureUrl ?? undefined} />
                <AvatarFallback>{user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>

              <h4 className="truncate text-sm font-semibold">@{user.username}</h4>
              {user.verificationStatus && user.verificationStatus !== "UNVERIFIED" && (
                <div className="mb-1 flex justify-center">
                  <VerificationBadge status={user.verificationStatus} summary={user.verifiedCredentialSummary} compact />
                </div>
              )}
              <p className="mb-1 truncate text-xs text-muted-foreground">{user.mutualFriends} mutual friends</p>
              <p className="mb-3 truncate text-xs text-muted-foreground">{user.reason}</p>
            </button>

            <Button
              size="sm"
              className={cn(
                "w-full h-8",
                requestingIds.has(user.id) && "bg-muted text-muted-foreground hover:bg-muted",
              )}
              variant={requestingIds.has(user.id) ? "outline" : "default"}
              onClick={() => void handleAddFriend(user.id)}
              disabled={requestingIds.has(user.id)}
            >
              {requestingIds.has(user.id) ? (
                "Request Sent"
              ) : (
                <>
                  <UserPlus className="h-4 w-4 mr-1" />
                  Add Friend
                </>
              )}
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}
