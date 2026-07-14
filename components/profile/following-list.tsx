"use client"

import { useState } from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Search } from "lucide-react"
import { apiFetch } from "@/lib/api/client"
import { useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { VerificationBadge, type VerificationApplicantType, type VerificationStatus } from "./verification-badge"

interface Following {
  id: string
  username: string
  accountType?: VerificationApplicantType | null
  verificationStatus?: VerificationStatus
  verifiedCredentialSummary?: string | null
  profilePictureUrl: string | null
}

type FollowingListProps = {
  searchQuery?: string
  hideSearch?: boolean
}

export function FollowingList({ searchQuery, hideSearch = false }: FollowingListProps) {
  const { openUserPreview } = useAppShell()
  const [internalSearchQuery, setInternalSearchQuery] = useState("")
  const { data, refresh } = useApiResource<{ items: Following[] }>("/following")
  const following = data?.items ?? []
  const effectiveSearchQuery = (searchQuery ?? internalSearchQuery).trim().toLowerCase()

  const filteredFollowing = following.filter(
    (user) => user.username.toLowerCase().includes(effectiveSearchQuery),
  )

  async function handleUnfollow(id: string) {
    await apiFetch("/unfollow", {
      method: "DELETE",
      body: { userId: id },
    })
    refresh()
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {!hideSearch && (
        <div className="sticky top-0 bg-background p-3 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search following..."
              value={internalSearchQuery}
              onChange={(event) => setInternalSearchQuery(event.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      )}

      <div className="px-4 py-2 text-sm text-muted-foreground">{filteredFollowing.length} following</div>

      {filteredFollowing.map((user) => (
        <div key={user.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
          <Avatar className="h-12 w-12">
            <AvatarImage src={user.profilePictureUrl ?? undefined} />
            <AvatarFallback>{user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>

          <button className="min-w-0 flex-1 text-left" onClick={() => openUserPreview(user.id)}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h4 className="truncate font-medium">@{user.username}</h4>
              {user.verificationStatus && user.verificationStatus !== "UNVERIFIED" && (
                <VerificationBadge status={user.verificationStatus} summary={user.verifiedCredentialSummary} compact />
              )}
            </div>
            <p className="text-sm text-muted-foreground truncate">Following</p>
          </button>

          <Button size="sm" variant="outline" onClick={() => void handleUnfollow(user.id)}>
            Following
          </Button>
        </div>
      ))}
    </div>
  )
}
