"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Download, Play, MoreVertical, X, Volume2, VolumeX } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useApiResource } from "@/hooks/use-api-resource"
import { apiFetch } from "@/lib/api/client"
import { useMediaAccessUrl } from "@/lib/api/use-media-access-url"
import { warmMediaCacheBatch } from "@/lib/media/cache"
import {
  canRunBackgroundRefresh,
  getAdaptiveBackgroundRefreshInterval,
  subscribeToBackgroundRefreshResume,
} from "@/lib/performance/background-refresh"
import { useAuth } from "@/components/providers/auth-provider"
import { AdaptiveVideo } from "@/components/media/adaptive-video"

const UPDATES_POLL_INTERVAL_MS = 180000

function isVideoUrl(url: string) {
  return /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i.test(url)
}

function formatStamp(value: string) {
  return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}

export function UpdatesCarousel() {
  const { user } = useAuth()
  const { data, refresh, setData } = useApiResource<{ items: any[] }>("/updates/feed?limit=200")
  const viewerVideoRef = useRef<HTMLVideoElement | null>(null)

  const [viewerOpen, setViewerOpen] = useState(false)
  const [viewerGroupIndex, setViewerGroupIndex] = useState(0)
  const [viewerItemIndex, setViewerItemIndex] = useState(0)
  const [progressState, setProgressState] = useState<{ itemId: string | null; value: number }>({ itemId: null, value: 0 })
  const [paused, setPaused] = useState(false)
  const [viewerVideoMuted, setViewerVideoMuted] = useState(true)

  const groups = useMemo(() => {
    const items = (data?.items ?? []).filter((item: any) => item.visibility === "PUBLIC")
    const grouped = new Map<string, any>()
    for (const item of items) {
      const current = grouped.get(item.user.id)
      if (current) {
        current.items.push(item)
        current.unseenCount += item.viewed ? 0 : 1
        if (+new Date(item.createdAt) > +new Date(current.preview.createdAt)) {
          current.preview = item
        }
        continue
      }
      grouped.set(item.user.id, {
        userId: item.user.id,
        user: item.user,
        items: [item],
        unseenCount: item.viewed ? 0 : 1,
        preview: item,
      })
    }
    return Array.from(grouped.values())
      .map((group) => ({ ...group, items: [...group.items].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt)) }))
      .sort((a, b) => +new Date(b.preview.createdAt) - +new Date(a.preview.createdAt))
  }, [data?.items])

  const viewerGroups = groups.filter((g) => g.unseenCount > 0).concat(groups.filter((g) => g.unseenCount === 0))
  const currentGroup = viewerGroups[viewerGroupIndex] ?? null
  const currentItem = currentGroup?.items[viewerItemIndex] ?? null
  const resolvedCurrentMediaUrl = useMediaAccessUrl(currentItem?.mediaUrl)
  const resolvedCurrentThumbnailUrl = useMediaAccessUrl(currentItem?.thumbnailUrl)
  const progress = viewerOpen && progressState.itemId === currentItem?.id ? progressState.value : 0

  useEffect(() => {
    warmMediaCacheBatch(groups.slice(0, 10).map((group) => group.preview.mediaUrl))
  }, [groups])

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!canRunBackgroundRefresh()) {
        return
      }

      void refresh()
    }, getAdaptiveBackgroundRefreshInterval(UPDATES_POLL_INTERVAL_MS))
    const unsubscribeResumeRefresh = subscribeToBackgroundRefreshResume(refresh)

    return () => {
      window.clearInterval(intervalId)
      unsubscribeResumeRefresh()
    }
  }, [refresh])

  useEffect(() => {
    if (!viewerOpen || !currentItem || currentItem.viewed || currentItem.user.id === user?.id) return
    setData((current) =>
      current
        ? {
            items: current.items.map((item) =>
              item.id === currentItem.id
                ? {
                    ...item,
                    viewed: true,
                  }
                : item,
            ),
          }
        : current,
    )
    void apiFetch("/updates/view", { method: "POST", body: { updateId: currentItem.id } }).catch(() => undefined)
  }, [currentItem, setData, user?.id, viewerOpen])

  useEffect(() => {
    if (!viewerOpen || !currentItem || paused) return
    if (isVideoUrl(currentItem.mediaUrl)) {
      return
    }

    const duration = 6000
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      const next = Math.min(100, ((Date.now() - startedAt) / duration) * 100)
      setProgressState({ itemId: currentItem.id, value: next })
      if (next >= 100) {
        window.clearInterval(timer)
        if (viewerItemIndex < (currentGroup?.items.length ?? 0) - 1) {
          setViewerItemIndex((c) => c + 1)
        } else if (viewerGroupIndex < viewerGroups.length - 1) {
          setViewerGroupIndex((c) => c + 1)
          setViewerItemIndex(0)
        } else {
          setViewerOpen(false)
        }
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [currentGroup?.items.length, currentItem, paused, viewerGroupIndex, viewerGroups.length, viewerItemIndex, viewerOpen])

  useEffect(() => {
    const video = viewerVideoRef.current
    if (!video || !viewerOpen || !currentItem || !isVideoUrl(currentItem.mediaUrl)) {
      return
    }

    if (paused) {
      video.pause()
      return
    }

    void video.play().catch(() => undefined)
  }, [currentItem, paused, viewerOpen])

  useEffect(() => {
    if (!viewerOpen) {
      return
    }

    warmMediaCacheBatch([
      currentItem?.mediaUrl,
      currentGroup?.items[viewerItemIndex + 1]?.mediaUrl,
      viewerGroups[viewerGroupIndex + 1]?.items[0]?.mediaUrl,
    ])
  }, [currentGroup?.items, currentItem?.mediaUrl, viewerGroupIndex, viewerGroups, viewerItemIndex, viewerOpen])

  if (groups.length === 0) {
    return null
  }

  function handlePrevious() {
    if (!currentGroup) return
    if (viewerItemIndex > 0) return setViewerItemIndex((current) => current - 1)
    if (viewerGroupIndex > 0) {
      const prev = viewerGroups[viewerGroupIndex - 1]
      setViewerGroupIndex((current) => current - 1)
      setViewerItemIndex(Math.max((prev?.items.length ?? 1) - 1, 0))
      return
    }
    setViewerOpen(false)
  }

  function handleNext() {
    if (!currentGroup) return
    if (viewerItemIndex < currentGroup.items.length - 1) return setViewerItemIndex((current) => current + 1)
    if (viewerGroupIndex < viewerGroups.length - 1) {
      setViewerGroupIndex((current) => current + 1)
      setViewerItemIndex(0)
      return
    }
    setViewerOpen(false)
  }

  return (
    <>
      <div className="flex gap-4 overflow-x-auto px-4 py-4 pb-4 scrollbar-hide border-b">
        {groups.map((group, index) => {
          const isViewed = group.unseenCount === 0
          return (
            <button
              key={group.userId}
              onClick={() => {
                const targetIndex = viewerGroups.findIndex((g) => g.userId === group.userId)
                if (targetIndex >= 0) {
                  setProgressState({ itemId: null, value: 0 })
                  setViewerGroupIndex(targetIndex)
                  setViewerItemIndex(0)
                  setViewerOpen(true)
                }
              }}
              className="group flex flex-col items-center gap-1 flex-shrink-0"
            >
              <div
                className={`rounded-full p-[2px] ${
                  isViewed
                    ? "bg-muted"
                    : "bg-gradient-to-tr from-yellow-400 to-fuchsia-600"
                }`}
              >
                <Avatar className="h-16 w-16 border-2 border-background">
                  <AvatarImage src={group.user.profilePictureUrl ?? undefined} />
                  <AvatarFallback>{group.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
              </div>
              <span className="text-xs truncate w-16 text-center text-muted-foreground group-hover:text-foreground">
                {group.user.username}
              </span>
            </button>
          )
        })}
      </div>

      <Dialog
        open={viewerOpen}
        onOpenChange={(open) => {
          if (!open) {
            setProgressState({ itemId: null, value: 0 })
          }
          setViewerOpen(open)
        }}
      >
        <DialogContent showCloseButton={false} className="h-[100dvh] w-screen max-w-none rounded-none border-0 bg-black p-0 sm:max-w-none">
          <DialogHeader className="sr-only">
            <DialogTitle>Status viewer</DialogTitle>
            <DialogDescription>View status updates.</DialogDescription>
          </DialogHeader>
          {currentItem && currentGroup && (
            <div className="flex h-full flex-col text-white">
              <div className="absolute inset-x-0 top-0 z-20 space-y-4 p-4">
                <div className="grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-1">
                  {currentGroup.items.map((item: any, index: number) => (
                    <div key={item.id} className="h-1 rounded-full bg-white/20">
                      <div
                        className="h-full rounded-full bg-white transition-all"
                        style={{
                          width: index < viewerItemIndex ? "100%" : index === viewerItemIndex ? `${progress}%` : "0%",
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10 border border-white/20">
                    <AvatarImage src={currentGroup.user.profilePictureUrl ?? undefined} />
                    <AvatarFallback>{currentGroup.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">@{currentGroup.user.username}</div>
                    <div className="text-xs text-white/70">{formatStamp(currentItem.createdAt)}</div>
                  </div>
                  {isVideoUrl(currentItem.mediaUrl) && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 rounded-full text-white hover:bg-white/10"
                      onClick={() => setViewerVideoMuted((current) => !current)}
                    >
                      {viewerVideoMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 rounded-full text-white hover:bg-white/10"
                    onClick={() => setViewerOpen(false)}
                  >
                    <X className="h-5 w-5" />
                  </Button>
                </div>
              </div>

              <div
                className="relative flex flex-1 items-center justify-center px-4 pt-20"
                onPointerDown={() => setPaused(true)}
                onPointerUp={() => setPaused(false)}
                onPointerCancel={() => setPaused(false)}
              >
                <button className="absolute inset-y-0 left-0 z-10 w-1/3" onClick={handlePrevious} />
                <button className="absolute inset-y-0 right-0 z-10 w-1/3" onClick={handleNext} />
                {isVideoUrl(currentItem.mediaUrl) ? (
                  <AdaptiveVideo
                    ref={viewerVideoRef}
                    src={resolvedCurrentMediaUrl ?? undefined}
                    poster={resolvedCurrentThumbnailUrl ?? undefined}
                    className="max-h-full w-full object-contain"
                    autoPlay
                    playsInline
                    muted={viewerVideoMuted}
                    onLoadedMetadata={(event) => {
                      const video = event.currentTarget
                      if (Number.isFinite(video.duration) && video.duration > 0) {
                        setProgressState({ itemId: currentItem.id, value: Math.min(100, (video.currentTime / video.duration) * 100) })
                      }
                    }}
                    onTimeUpdate={(event) => {
                      const video = event.currentTarget
                      if (Number.isFinite(video.duration) && video.duration > 0) {
                        setProgressState({ itemId: currentItem.id, value: Math.min(100, (video.currentTime / video.duration) * 100) })
                      }
                    }}
                    onEnded={handleNext}
                  />
                ) : (
                  <img
                    src={resolvedCurrentMediaUrl ?? undefined}
                    alt={currentItem.caption ?? currentGroup.user.username}
                    className="max-h-full w-full object-contain"
                  />
                )}
              </div>

              {currentItem.caption && (
                <div className="bg-gradient-to-t from-black via-black/85 to-transparent px-4 pb-6 pt-4 text-sm leading-6 text-white/90">
                  {currentItem.caption}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
