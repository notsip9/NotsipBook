"use client"

import { useMemo, useState } from "react"
import { Archive, Film, Grid3X3, ImageIcon, PlusSquare, Sparkles } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useApiResource } from "@/hooks/use-api-resource"
import { useAuth } from "@/components/providers/auth-provider"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { usePlatformRuntime } from "@/components/providers/platform-runtime-provider"
import { PostStudioDialog } from "./post-studio-dialog"
import { ReelStudioDialog } from "./reel-studio-dialog"
import { OwnedPostCard, OwnedReelCard, StudioActionCard, type ContentTab, type OwnedPost, type OwnedReel } from "./studio-shared"
import { cn } from "@/lib/utils"

export function AddContent() {
  const { user, stats, refresh } = useAuth()
  const { isFeatureEnabled } = usePlatformRuntime()
  const { setFeedSubTab } = useAppShell()
  const { data: postsData, refresh: refreshPosts } = useApiResource<{ items: OwnedPost[] }>("/posts/feed?limit=100")
  const { data: reelsData, refresh: refreshReels } = useApiResource<{ items: OwnedReel[] }>("/reels/feed?limit=100")

  const [activeTab, setActiveTab] = useState<ContentTab>("posts")
  const [postOpen, setPostOpen] = useState(false)
  const [reelOpen, setReelOpen] = useState(false)
  const postsEnabled = isFeatureEnabled("social.posts")
  const reelsEnabled = isFeatureEnabled("social.reels")

  const ownedPosts = useMemo(
    () => (postsData?.items ?? []).filter((post) => post.user.id === user?.id),
    [postsData?.items, user?.id],
  )
  const ownedReels = useMemo(
    () => (reelsData?.items ?? []).filter((reel) => reel.user.id === user?.id),
    [reelsData?.items, user?.id],
  )

  async function handlePostPublished() {
    setFeedSubTab("posts")
    setActiveTab("posts")
    await Promise.all([refresh(), refreshPosts()])
  }

  async function handleReelPublished() {
    setFeedSubTab("reels")
    setActiveTab("reels")
    await Promise.all([refresh(), refreshReels()])
  }

  async function handlePostDeleted() {
    await Promise.all([refresh(), refreshPosts()])
  }

  async function handleReelDeleted() {
    await Promise.all([refresh(), refreshReels()])
  }

  return (
    <div className="flex-1 overflow-y-auto bg-background">
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5">
        <section className="overflow-hidden rounded-[2rem] border bg-card shadow-sm">
          <div className="flex flex-col gap-5 p-5 md:flex-row md:items-center md:p-7">
            <Avatar className="h-20 w-20 border-2 border-primary md:h-24 md:w-24">
            <AvatarImage src={user?.profilePictureUrl ?? undefined} />
            <AvatarFallback>{user?.username.slice(0, 2).toUpperCase() ?? "NB"}</AvatarFallback>
          </Avatar>

            <div className="min-w-0 flex-1 space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <h3 className="truncate text-xl font-semibold">@{user?.username}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{user?.bio || "No bio yet."}</p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" className="rounded-full" onClick={() => setPostOpen(true)} disabled={!postsEnabled}>
                    <PlusSquare className="mr-2 h-4 w-4" />
                    Post
                  </Button>
                  <Button type="button" variant="outline" className="rounded-full" onClick={() => setReelOpen(true)} disabled={!reelsEnabled}>
                    <Film className="mr-2 h-4 w-4" />
                    Reel
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center sm:max-w-md">
                <div className="rounded-2xl bg-muted/50 px-3 py-3">
                  <span className="block text-lg font-bold">{stats?.posts ?? 0}</span>
                  <span className="text-xs text-muted-foreground">Posts</span>
                </div>
                <div className="rounded-2xl bg-muted/50 px-3 py-3">
                  <span className="block text-lg font-bold">{stats?.followers ?? 0}</span>
                  <span className="text-xs text-muted-foreground">Followers</span>
                </div>
                <div className="rounded-2xl bg-muted/50 px-3 py-3">
                  <span className="block text-lg font-bold">{stats?.following ?? 0}</span>
                  <span className="text-xs text-muted-foreground">Following</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-[2rem] border bg-card/70 p-5">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                Creator center
              </div>
              <h2 className="text-3xl font-semibold tracking-tight">Create New</h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Choose the format, preview it in the same shape users will see, then publish to the feed or reels surface.
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <StudioActionCard
              icon={<ImageIcon className="h-8 w-8" />}
              title="Create Post"
              description="Share photos or videos with captions, image tuning, crop presets, and a clean feed preview before publishing."
              onClick={() => setPostOpen(true)}
              disabled={!postsEnabled}
            />
            <StudioActionCard
              icon={<Film className="h-8 w-8" />}
              title="Create Reel"
              description="Upload a vertical video, set trim markers, choose a cover frame, tune playback, and preview it like a real reel."
              onClick={() => setReelOpen(true)}
              disabled={!reelsEnabled}
            />
          </div>
        </section>

      <div className="sticky top-0 z-10 flex rounded-[1.5rem] border bg-card/95 backdrop-blur">
        <button
          onClick={() => setActiveTab("posts")}
          className={cn(
            "relative flex flex-1 items-center justify-center gap-2 py-3 transition-colors",
            activeTab === "posts" ? "border-b-2 border-primary text-primary" : "text-muted-foreground",
          )}
        >
          <Grid3X3 className="h-5 w-5" />
          <span className="text-sm font-medium">Posts</span>
        </button>
        <button
          onClick={() => setActiveTab("reels")}
          className={cn(
            "relative flex flex-1 items-center justify-center gap-2 py-3 transition-colors",
            activeTab === "reels" ? "border-b-2 border-primary text-primary" : "text-muted-foreground",
          )}
        >
          <Film className="h-5 w-5" />
          <span className="text-sm font-medium">Reels</span>
        </button>
        <button
          onClick={() => setActiveTab("archived")}
          className={cn(
            "relative flex flex-1 items-center justify-center gap-2 py-3 transition-colors",
            activeTab === "archived" ? "border-b-2 border-primary text-primary" : "text-muted-foreground",
          )}
        >
          <Archive className="h-5 w-5" />
          <span className="text-sm font-medium">Archived</span>
        </button>
      </div>

      <div className="space-y-4 pb-6">
        {activeTab === "posts" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-lg font-semibold">Your posts</h4>
              <Badge variant="outline">{ownedPosts.length}</Badge>
            </div>
            {ownedPosts.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {ownedPosts.map((post) => (
                  <OwnedPostCard key={post.id} post={post} onDeleted={handlePostDeleted} />
                ))}
              </div>
            ) : (
              <Card className="p-6 text-sm text-muted-foreground">
                Your published posts will appear here as soon as you share them.
              </Card>
            )}
          </div>
        )}

        {activeTab === "reels" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-lg font-semibold">Your reels</h4>
              <Badge variant="outline">{ownedReels.length}</Badge>
            </div>
            {ownedReels.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {ownedReels.map((reel) => (
                  <OwnedReelCard key={reel.id} reel={reel} onDeleted={handleReelDeleted} />
                ))}
              </div>
            ) : (
              <Card className="p-6 text-sm text-muted-foreground">
                Your published reels will appear here as soon as you share them.
              </Card>
            )}
          </div>
        )}

        {activeTab === "archived" && (
          <Card className="space-y-2 p-6 text-center text-muted-foreground">
            <div className="font-medium text-foreground">Archived and saved content</div>
            <div className="text-sm">
              Bookmarked posts already persist through the backend. This surface is reserved for archived feed items next.
            </div>
          </Card>
        )}
      </div>

      <PostStudioDialog open={postOpen} onOpenChange={setPostOpen} user={user} onPublished={handlePostPublished} />
      <ReelStudioDialog open={reelOpen} onOpenChange={setReelOpen} user={user} onPublished={handleReelPublished} />
      </div>
    </div>
  )
}
