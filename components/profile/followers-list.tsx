"use client"

import { useEffect, useState } from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { apiFetch } from "@/lib/api/client"
import { useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { VerificationBadge, type VerificationApplicantType, type VerificationStatus } from "./verification-badge"

interface Follower {
  id: string
  username: string
  accountType?: VerificationApplicantType | null
  verificationStatus?: VerificationStatus
  verifiedCredentialSummary?: string | null
  profilePictureUrl: string | null
}

type FollowersListProps = {
  searchQuery?: string
  hideSearch?: boolean
}

export function FollowersList({ searchQuery, hideSearch = false }: FollowersListProps) {
  const { openUserPreview } = useAppShell()
  const [internalSearchQuery, setInternalSearchQuery] = useState("")
  const [followingBack, setFollowingBack] = useState<Set<string>>(new Set())
  const { data, refresh } = useApiResource<{ items: Follower[] }>("/followers")
  const effectiveSearchQuery = (searchQuery ?? internalSearchQuery).trim().toLowerCase()

  useEffect(() => {
    apiFetch<{ items: Array<{ id: string }> }>("/following")
      .then((payload) => setFollowingBack(new Set(payload.items.map((item) => item.id))))
      .catch(() => setFollowingBack(new Set()))
  }, [data])

  const followers = data?.items ?? []
  const filteredFollowers = followers.filter(
    (follower) => follower.username.toLowerCase().includes(effectiveSearchQuery),
  )

  async function handleFollowBack(id: string) {
    if (followingBack.has(id)) {
      await apiFetch("/unfollow", {
        method: "DELETE",
        body: { userId: id },
      })
      setFollowingBack((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    } else {
      await apiFetch("/follow", {
        method: "POST",
        body: { userId: id },
      })
      setFollowingBack((current) => new Set(current).add(id))
      refresh()
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {!hideSearch && (
        <div className="sticky top-0 bg-background p-3 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search followers..."
              value={internalSearchQuery}
              onChange={(event) => setInternalSearchQuery(event.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      )}

      <div className="px-4 py-2 text-sm text-muted-foreground">{filteredFollowers.length} followers</div>

      {filteredFollowers.map((follower) => {
        const isFollowing = followingBack.has(follower.id)
        return (
          <div key={follower.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
            <Avatar className="h-12 w-12">
              <AvatarImage src={follower.profilePictureUrl ?? undefined} />
              <AvatarFallback>{follower.username.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>

            <button className="min-w-0 flex-1 text-left" onClick={() => openUserPreview(follower.id)}>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h4 className="truncate font-medium">@{follower.username}</h4>
                {follower.verificationStatus && follower.verificationStatus !== "UNVERIFIED" && (
                  <VerificationBadge status={follower.verificationStatus} summary={follower.verifiedCredentialSummary} compact />
                )}
              </div>
              <p className="text-sm text-muted-foreground truncate">Follower</p>
            </button>

            <Button
              size="sm"
              variant={isFollowing ? "outline" : "default"}
              className={cn("min-w-[90px]", isFollowing && "text-foreground")}
              onClick={() => void handleFollowBack(follower.id)}
            >
              {isFollowing ? "Following" : "Follow Back"}
            </Button>
          </div>
        )
      })}
    </div>
  )
}
