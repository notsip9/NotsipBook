"use client"

import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useApiResource } from "@/hooks/use-api-resource"
import { apiFetch } from "@/lib/api/client"
import { useEffect, useState } from "react"
import { useRealtime } from "@/components/providers/realtime-provider"
import { useActivity } from "@/components/providers/activity-provider"
import { mutateApiResourceCache } from "@/hooks/use-api-resource"
import { promptAndReportUser } from "@/lib/moderation/report-user"
import { syncFollowStateAcrossFeedCaches } from "@/lib/social/follow-cache"
import { openConfirmDialog } from "@/components/providers/interaction-provider"
import { VerificationBadge, type VerificationApplicantType, type VerificationStatus } from "@/components/profile/verification-badge"

const EMPTY_UUID = "00000000-0000-0000-0000-000000000000"

type UserPreviewPayload = {
  user: {
    id: string
    username: string
    bio: string | null
    accountType?: VerificationApplicantType | null
    verificationStatus?: VerificationStatus
    verifiedCredentialSummary?: string | null
    profilePictureUrl: string | null
    coverPhotoUrl: string | null
    createdAt: string
    isOnline: boolean
  }
  stats: {
    friends: number
    followers: number
    following: number
    posts: number
    reels: number
  }
  relationship: {
    isSelf: boolean
    isFriend: boolean
    isFollowing: boolean
    isFollowedBy: boolean
    isBlocked: boolean
    hasBlockedYou: boolean
  }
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

export function UserPreviewDialog() {
  const [profileImageOpen, setProfileImageOpen] = useState(false)
  const { previewUserId, closeUserPreview, openChat } = useAppShell()
  const { socket, connected } = useRealtime()
  const { refresh: refreshActivity } = useActivity()
  const { data, loading, refresh, setData } = useApiResource<UserPreviewPayload>(`/users/${previewUserId ?? EMPTY_UUID}`, {
    enabled: Boolean(previewUserId),
  })

  async function handleStartChat() {
    if (!data?.user) {
      return
    }

    const payload = await apiFetch<{ chat: ChatSummary }>("/chats/create", {
      method: "POST",
      body: {
        type: "PRIVATE",
        memberIds: [data.user.id],
      },
    })

    mutateApiResourceCache<{ items: ChatSummary[] }>("/chats", (current) => {
      const items = current?.items ?? []
      const withoutDuplicate = items.filter((chat) => chat.id !== payload.chat.id)
      return {
        items: [payload.chat, ...withoutDuplicate],
      }
    })

    closeUserPreview()
    openChat({ chatId: payload.chat.id })
  }

  async function handleFriendAction() {
    if (!data?.user) {
      return
    }

    await apiFetch("/friends/request", {
      method: "POST",
      body: { receiverId: data.user.id },
    })
    await refreshActivity()
    toast.success("Friend request sent.")
    refresh()
  }

  async function handleFollowAction() {
    if (!data?.user) {
      return
    }

    const nextIsFollowing = !data.relationship.isFollowing

    if (data.relationship.isFollowing) {
      await apiFetch("/unfollow", {
        method: "DELETE",
        body: { userId: data.user.id },
      })
      toast.success("Unfollowed.")
    } else {
      await apiFetch("/follow", {
        method: "POST",
        body: { userId: data.user.id },
      })
      toast.success("Following user.")
    }

    syncFollowStateAcrossFeedCaches(data.user.id, nextIsFollowing)
    setData((current) =>
      current
        ? {
            ...current,
            relationship: {
              ...current.relationship,
              isFollowing: nextIsFollowing,
            },
            stats: {
              ...current.stats,
              followers: Math.max(
                0,
                current.stats.followers + (nextIsFollowing === current.relationship.isFollowing ? 0 : nextIsFollowing ? 1 : -1),
              ),
            },
          }
        : current,
    )
  }

  async function handleReport() {
    if (!data?.user) {
      return
    }

    await promptAndReportUser({
      userId: data.user.id,
      username: data.user.username,
    })
  }

  async function handleBlock() {
    if (
      !data?.user ||
      !(await openConfirmDialog({
        title: `Block @${data.user.username}?`,
        description: "They will no longer be able to contact you or appear normally across your feed, chats, and profile surfaces.",
        confirmLabel: "Block user",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return
    }

    await apiFetch("/moderation/block", {
      method: "POST",
      body: { userId: data.user.id },
    })
    toast.success("User blocked.")
    closeUserPreview()
  }

  useEffect(() => {
    if (!socket || !previewUserId) {
      return
    }

    const handleFriendsUpdated = () => {
      void refresh()
    }

    socket.on("friends_updated", handleFriendsUpdated)
    socket.on("notification_receive", handleFriendsUpdated)

    return () => {
      socket.off("friends_updated", handleFriendsUpdated)
      socket.off("notification_receive", handleFriendsUpdated)
    }
  }, [previewUserId, refresh, socket])

  return (
    <>
      <Dialog open={Boolean(previewUserId)} onOpenChange={(open) => !open && closeUserPreview()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Profile</DialogTitle>
            <DialogDescription>Quick profile view with relationship actions.</DialogDescription>
          </DialogHeader>

        {loading && !data ? (
          <div className="text-sm text-muted-foreground">Loading profile...</div>
        ) : data ? (
          <div className="space-y-5">
            <div className="rounded-3xl border bg-card">
              <div
                className="h-28 rounded-t-3xl bg-cover bg-center"
                style={{
                  backgroundImage: data.user.coverPhotoUrl
                    ? `linear-gradient(to bottom, rgba(15,23,42,0.15), rgba(15,23,42,0.45)), url(${data.user.coverPhotoUrl})`
                    : "linear-gradient(135deg, rgba(16,185,129,0.35), rgba(59,130,246,0.28))",
                }}
              />
              <div className="px-5 pb-5">
                <button className="-mt-8 rounded-full" onClick={() => setProfileImageOpen(true)}>
                  <Avatar className="h-16 w-16 border-4 border-background">
                    <AvatarImage src={data.user.profilePictureUrl ?? undefined} />
                    <AvatarFallback>{data.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                </button>

                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-lg font-semibold">@{data.user.username}</div>
                      <VerificationBadge
                        status={data.user.verificationStatus ?? "UNVERIFIED"}
                        summary={data.user.verifiedCredentialSummary}
                        compact
                      />
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {connected && data.user.isOnline ? "Online now" : `Joined ${new Date(data.user.createdAt).toLocaleDateString()}`}
                    </div>
                  </div>
                </div>

                {data.user.verifiedCredentialSummary && (
                  <div className="mt-3 rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                    {data.user.verifiedCredentialSummary}
                  </div>
                )}

                <p className="mt-3 text-sm text-muted-foreground">{data.user.bio || "No bio yet."}</p>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {[
                ["Friends", data.stats.friends],
                ["Followers", data.stats.followers],
                ["Following", data.stats.following],
                ["Posts", data.stats.posts],
                ["Reels", data.stats.reels],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-2xl border bg-muted/40 p-3 text-center">
                  <div className="text-base font-semibold">{Number(value)}</div>
                  <div className="text-[11px] text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>

            {!data.relationship.isSelf && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant={data.relationship.isFriend ? "outline" : "default"}
                    onClick={() => void (data.relationship.isFriend ? handleStartChat() : handleFriendAction())}
                  >
                    {data.relationship.isFriend ? "Message" : "Add friend"}
                  </Button>
                  <Button variant="outline" onClick={() => void handleFollowAction()}>
                    {data.relationship.isFollowing ? "Following" : "Follow"}
                  </Button>
                </div>

                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => void handleReport()}>
                    Report
                  </Button>
                  <Button variant="destructive" className="flex-1" onClick={() => void handleBlock()}>
                    Block
                  </Button>
                </div>
              </div>
            )}

            {data.relationship.isSelf && (
              <div className="rounded-2xl border bg-muted/40 p-4 text-sm text-muted-foreground">
                This is your own profile. Use the profile tab and settings to update it.
              </div>
            )}
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">Profile unavailable.</div>
        )}
        </DialogContent>
      </Dialog>

      <Dialog open={profileImageOpen} onOpenChange={setProfileImageOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-black/95 p-2 sm:max-w-xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Profile photo</DialogTitle>
            <DialogDescription>Expanded profile picture preview.</DialogDescription>
          </DialogHeader>
          {data?.user.profilePictureUrl ? (
            <img src={data.user.profilePictureUrl} alt={`@${data.user.username}`} className="max-h-[82vh] w-full rounded-2xl object-contain" />
          ) : (
            <div className="rounded-2xl border border-white/10 px-4 py-10 text-center text-sm text-white/70">
              No profile photo yet.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
