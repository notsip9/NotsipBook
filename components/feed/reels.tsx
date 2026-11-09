"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  Bookmark,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Music,
  Play,
  Repeat2,
  Send,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { buildPublicReelUrl, getFeedDeepLinkUrl } from "@/lib/public-share-url"
import { ApiError, apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { getApiResourceCache, mutateApiResourceCachesMatching, setApiResourceCache, useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { claimSharedFeedPlayback, releaseSharedFeedPlayback, useSharedFeedAudio } from "./shared-feed-audio"
import { promptAndReportUser } from "@/lib/moderation/report-user"
import { Input } from "@/components/ui/input"
import { syncFollowStateAcrossFeedCaches } from "@/lib/social/follow-cache"
import { enqueueQueuedFeedLikeToggle, subscribeToFeedLikeSync, toggleLikeState } from "@/lib/social/engagement-queue"
import { AdaptiveVideo } from "@/components/media/adaptive-video"
import { useMediaAccessUrl } from "@/lib/api/use-media-access-url"
import { openConfirmDialog } from "@/components/providers/interaction-provider"
import { warmMediaCacheBatch } from "@/lib/media/cache"
import {
  canRunBackgroundRefresh,
  getAdaptiveBackgroundRefreshInterval,
  subscribeToBackgroundRefreshResume,
} from "@/lib/performance/background-refresh"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface Reel {
  id: string
  videoUrl: string
  thumbnailUrl: string | null
  caption: string
  music: string | null
  visibility: "PUBLIC" | "FRIENDS_ONLY" | "PRIVATE"
  views: number
  shareCount: number
  likesCount: number
  commentsCount: number
  bookmarksCount: number
  repostsCount: number
  liked: boolean
  bookmarked: boolean
  reposted: boolean
  comments: ReelComment[]
  viewerContext: {
    isFollowingAuthor: boolean
    isOwnAuthor: boolean
  }
  user: {
    id: string
    username: string
    profilePictureUrl: string | null
  }
}

interface ChatTarget {
  id: string
  type: "PRIVATE" | "GROUP" | "COMMUNITY"
  name: string
  members: Array<{
    userId: string
    user: {
      id?: string
      username: string
      profilePictureUrl: string | null
    }
  }>
}

interface ReelComment {
  id: string
  content: string
  createdAt: string
  updatedAt: string
  user: {
    id: string
    username: string
    profilePictureUrl: string | null
  }
  viewerContext?: {
    canDelete: boolean
  }
}

type ReelsFeedPayload = {
  items: Reel[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNextPage: boolean
    hasPreviousPage: boolean
  }
}

type ReelFeedEntry = {
  key: string
  reel: Reel
}

const REEL_TAP_MOVEMENT_THRESHOLD = 14
const REEL_HOLD_DELAY_MS = 240
const REELS_PAGE_LIMIT = 4
const REELS_POLL_INTERVAL_MS = 120000

function getReelsFeedPath(page: number) {
  return `/reels/feed?page=${page}&limit=${REELS_PAGE_LIMIT}`
}

function formatNumber(num: number) {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`
  return num.toString()
}

function getReelUrl(reelId: string) {
  return buildPublicReelUrl(reelId)
}

function getReelChatUrl(reel: Reel) {
  return reel.visibility === "PUBLIC" ? getReelUrl(reel.id) : getFeedDeepLinkUrl("r", reel.id)
}

function buildSharedReelMessage(reel: Reel) {
  const caption = reel.caption.trim()
  return [
    `Shared a reel from @${reel.user.username}`,
    caption ? `"${caption.slice(0, 180)}${caption.length > 180 ? "..." : ""}"` : null,
    getReelChatUrl(reel),
  ]
    .filter(Boolean)
    .join("\n")
}

function getChatTargetLabel(chat: ChatTarget) {
  return chat.type === "PRIVATE" ? chat.name : `${chat.name} (${chat.type.toLowerCase()})`
}

function mergeUniqueReels(current: Reel[], next: Reel[]) {
  const map = new Map(current.map((reel) => [reel.id, reel]))

  for (const reel of next) {
    map.set(reel.id, {
      ...(map.get(reel.id) ?? {}),
      ...reel,
      viewerContext: {
        ...(map.get(reel.id)?.viewerContext ?? {}),
        ...reel.viewerContext,
      },
      user: {
        ...(map.get(reel.id)?.user ?? {}),
        ...reel.user,
      },
    })
  }

  return Array.from(map.values())
}

function shuffleReels(reels: Reel[], lastReel: Reel | null) {
  const shuffled = [...reels]

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex]!, shuffled[index]!]
  }

  if (lastReel && shuffled.length > 1 && shuffled[0]?.id === lastReel.id) {
    const alternativeIndex = shuffled.findIndex((candidate) => candidate.id !== lastReel.id)
    if (alternativeIndex > 0) {
      ;[shuffled[0], shuffled[alternativeIndex]] = [shuffled[alternativeIndex]!, shuffled[0]!]
    }
  }

  if (lastReel && shuffled.length > 2 && shuffled[0]?.user.id === lastReel.user.id && shuffled[1]?.user.id === lastReel.user.id) {
    const alternativeIndex = shuffled.findIndex((candidate, index) => index > 1 && candidate.user.id !== lastReel.user.id)
    if (alternativeIndex > 1) {
      ;[shuffled[1], shuffled[alternativeIndex]] = [shuffled[alternativeIndex]!, shuffled[1]!]
    }
  }

  return shuffled
}

function ReelCard({
  reel,
  highlighted,
  shouldMountVideo,
  autoScrollEnabled,
  onReelUpdated,
  onReelDeleted,
  onAuthorFollowStateChange,
  onOpenProfile,
  onHighlightConsumed,
}: {
  reel: Reel
  highlighted: boolean
  shouldMountVideo: boolean
  autoScrollEnabled: boolean
  onReelUpdated: (reel: Reel) => void
  onReelDeleted: (reelId: string) => void
  onAuthorFollowStateChange: (authorId: string, isFollowing: boolean) => void
  onOpenProfile: (userId: string) => void
  onHighlightConsumed: () => void
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const tapTimeoutRef = useRef<number | null>(null)
  const holdTimeoutRef = useRef<number | null>(null)
  const holdTriggeredRef = useRef(false)
  const lastTapRef = useRef(0)
  const gestureRef = useRef({
    startX: 0,
    startY: 0,
    moved: false,
  })
  const [isPlaying, setIsPlaying] = useState(false)
  const [showLikeBurst, setShowLikeBurst] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [commentDraft, setCommentDraft] = useState("")
  const [submittingComment, setSubmittingComment] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [sendTargets, setSendTargets] = useState<ChatTarget[]>([])
  const [loadingSendTargets, setLoadingSendTargets] = useState(false)
  const [sendingToChatId, setSendingToChatId] = useState<string | null>(null)
  const [reposting, setReposting] = useState(false)
  const [deletingReel, setDeletingReel] = useState(false)
  const { muted, toggleMuted } = useSharedFeedAudio()
  const {
    data: commentsData,
    loading: loadingComments,
    refresh: refreshComments,
    setData: setCommentsData,
  } = useApiResource<{ items: ReelComment[] }>(`/reels/${reel.id}/comments?limit=100`, {
    enabled: commentsOpen,
  })
  const comments = commentsData?.items ?? reel.comments
  const following = reel.viewerContext.isFollowingAuthor
  const resolvedVideoUrl = useMediaAccessUrl(reel.videoUrl)
  const resolvedThumbnailUrl = useMediaAccessUrl(reel.thumbnailUrl)

  useEffect(() => {
    if (!highlighted || !ref.current) {
      return
    }

    ref.current.scrollIntoView({ behavior: "smooth", block: "center" })
    onHighlightConsumed()
  }, [highlighted, onHighlightConsumed])

  const playReel = useCallback(async () => {
    if (!videoRef.current) {
      return
    }

    claimSharedFeedPlayback(reel.id, videoRef.current)
    await videoRef.current.play().catch(() => undefined)
    setIsPlaying(!videoRef.current.paused)
  }, [reel.id])

  const pauseReel = useCallback(() => {
    if (!videoRef.current) {
      return
    }

    videoRef.current.pause()
    releaseSharedFeedPlayback(reel.id, videoRef.current)
    setIsPlaying(false)
  }, [reel.id])

  const handleVideoEnded = useCallback(() => {
    if (!autoScrollEnabled) {
      return
    }

    const slide = ref.current?.closest<HTMLElement>("[data-reel-slide]")
    if (!slide) {
      return
    }

    const rect = slide.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const visibleHeight = Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0)
    if (visibleHeight < Math.min(rect.height, viewportHeight) * 0.55) {
      return
    }

    const nextSlide = slide.nextElementSibling
    if (nextSlide instanceof HTMLElement && nextSlide.id.startsWith("reel-")) {
      nextSlide.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, [autoScrollEnabled])

  useEffect(() => {
    if (!shouldMountVideo) {
      setIsPlaying(false)
      pauseReel()
      return
    }

    if (!videoRef.current) {
      pauseReel()
      return
    }

    const video = videoRef.current
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.72) {
          void playReel()
          return
        }

        pauseReel()
      },
      {
        threshold: [0.35, 0.72, 0.95],
      },
    )

    observer.observe(video)
    return () => {
      observer.disconnect()
      releaseSharedFeedPlayback(reel.id, video)
    }
  }, [pauseReel, playReel, reel.id, reel.videoUrl, shouldMountVideo])

  useEffect(() => {
    if (!videoRef.current) {
      return
    }

    videoRef.current.muted = muted
    videoRef.current.defaultMuted = muted
    if (!muted && isPlaying) {
      void playReel()
    }
  }, [isPlaying, muted, playReel])

  useEffect(() => {
    if (!videoRef.current) {
      return
    }

    const video = videoRef.current
    const handlePlay = () => {
      claimSharedFeedPlayback(reel.id, video)
      setIsPlaying(true)
    }
    const handlePause = () => {
      releaseSharedFeedPlayback(reel.id, video)
      setIsPlaying(false)
    }

    video.addEventListener("play", handlePlay)
    video.addEventListener("pause", handlePause)
    video.addEventListener("ended", handlePause)

    return () => {
      video.removeEventListener("play", handlePlay)
      video.removeEventListener("pause", handlePause)
      video.removeEventListener("ended", handlePause)
    }
  }, [reel.id])

  useEffect(() => {
    const currentVideo = videoRef.current

    return () => {
      if (tapTimeoutRef.current) {
        window.clearTimeout(tapTimeoutRef.current)
      }
      if (holdTimeoutRef.current) {
        window.clearTimeout(holdTimeoutRef.current)
      }
      if (currentVideo) {
        releaseSharedFeedPlayback(reel.id, currentVideo)
      }
    }
  }, [reel.id])

  async function handleLike() {
    const optimisticReel = toggleLikeState(reel)
    onReelUpdated(optimisticReel)

    try {
      const payload = await apiFetch<{ reel: Reel }>(`/reels/${reel.id}/like`, {
        method: "POST",
      })
      onReelUpdated(payload.reel)
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        enqueueQueuedFeedLikeToggle("reel", reel.id)
        toast("Like queued. It will sync when the connection comes back.")
        return
      }

      onReelUpdated(reel)
      toast.error(getUserFacingErrorMessage(error, "Unable to update this reel right now."))
    }
  }

  async function handleBookmark() {
    try {
      const payload = await apiFetch<{ reel: Reel }>(`/reels/${reel.id}/bookmark`, {
        method: "POST",
      })
      onReelUpdated(payload.reel)
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to save this reel."))
    }
  }

  async function handleFollow() {
    if (reel.viewerContext.isOwnAuthor) {
      return
    }

    if (following) {
      await apiFetch("/unfollow", {
        method: "DELETE",
        body: { userId: reel.user.id },
      })
      syncFollowStateAcrossFeedCaches(reel.user.id, false)
      onAuthorFollowStateChange(reel.user.id, false)
      toast.success("Unfollowed.")
      return
    }

    await apiFetch("/follow", {
      method: "POST",
      body: { userId: reel.user.id },
    })
    syncFollowStateAcrossFeedCaches(reel.user.id, true)
    onAuthorFollowStateChange(reel.user.id, true)
    toast.success("Following user.")
  }

  function openComments() {
    setCommentsOpen(true)
    void refreshComments()
  }

  async function handleSubmitComment() {
    const content = commentDraft.trim()
    if (!content || submittingComment) {
      return
    }

    setSubmittingComment(true)

    try {
      const payload = await apiFetch<{ comment: ReelComment; reel: Reel }>(`/reels/${reel.id}/comment`, {
        method: "POST",
        body: { content },
      })
      onReelUpdated(payload.reel)
      setCommentsData((current) => ({
        items: [...(current?.items ?? comments), payload.comment],
      }))
      setCommentDraft("")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to post your comment."))
    } finally {
      setSubmittingComment(false)
    }
  }

  async function handleOpenSend() {
    setSendOpen(true)
    if (sendTargets.length > 0 || loadingSendTargets) {
      return
    }

    setLoadingSendTargets(true)
    try {
      const payload = await apiFetch<{ items: ChatTarget[] }>("/chats?limit=60")
      setSendTargets(payload.items)
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to load chats."))
    } finally {
      setLoadingSendTargets(false)
    }
  }

  async function handleSendToChat(chatId: string) {
    if (sendingToChatId) {
      return
    }

    setSendingToChatId(chatId)
    try {
      await apiFetch("/messages", {
        method: "POST",
        body: {
          chatId,
          type: "TEXT",
          content: buildSharedReelMessage(reel),
          metadata: {
            sharedReelId: reel.id,
            sharedReelAuthorId: reel.user.id,
            sharedReelAuthorUsername: reel.user.username,
            sharedReelCaption: reel.caption,
            sharedReelMediaType: "VIDEO",
            sharedReelVideoUrl: reel.videoUrl,
            sharedReelThumbnailUrl: reel.thumbnailUrl,
          },
        },
      })
      const payload = await apiFetch<{ reel: Reel }>(`/reels/${reel.id}/share`, {
        method: "POST",
      })
      onReelUpdated(payload.reel)
      toast.success("Reel sent.")
      setSendOpen(false)
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to send this reel."))
    } finally {
      setSendingToChatId(null)
    }
  }

  async function handleShare() {
    if (reel.visibility !== "PUBLIC") {
      toast.info("Only public reels can be shared outside NotsipBook.")
      return
    }

    const url = getReelUrl(reel.id)

    try {
      if (navigator.share) {
        await navigator.share({
          title: `Reel from @${reel.user.username}`,
          text: reel.caption || `Check out this reel from @${reel.user.username}.`,
          url,
        })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success("Reel link copied.")
      }

      const payload = await apiFetch<{ reel: Reel }>(`/reels/${reel.id}/share`, {
        method: "POST",
      })
      onReelUpdated(payload.reel)
    } catch (error) {
      if ((error as Error | undefined)?.name !== "AbortError") {
        toast.error("Unable to share this reel.")
      }
    }
  }

  async function handleRepost() {
    if (reposting || reel.viewerContext.isOwnAuthor) {
      return
    }

    setReposting(true)
    try {
      const payload = await apiFetch<{ reel: Reel; reposted: boolean }>(`/reels/${reel.id}/repost`, {
        method: "POST",
      })
      onReelUpdated(payload.reel)
      toast.success(payload.reposted ? "Reposted to your network." : "Repost removed.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to repost this reel."))
    } finally {
      setReposting(false)
    }
  }

  async function handleDeleteReel() {
    if (!reel.viewerContext.isOwnAuthor || deletingReel) {
      return
    }

    const confirmed = await openConfirmDialog({
      title: "Delete this reel?",
      description: "This removes the reel, comments, likes, saves, reposts, and its uploaded media from the feed.",
      confirmLabel: "Delete reel",
      cancelLabel: "Keep reel",
      destructive: true,
    })

    if (!confirmed) {
      return
    }

    setDeletingReel(true)
    try {
      await apiFetch(`/reels/${reel.id}`, {
        method: "DELETE",
      })
      onReelDeleted(reel.id)
      toast.success("Reel deleted.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this reel."))
    } finally {
      setDeletingReel(false)
    }
  }

  async function handleDeleteComment(comment: ReelComment) {
    if (!comment.viewerContext?.canDelete) {
      return
    }

    const confirmed = await openConfirmDialog({
      title: "Delete comment?",
      description: "This removes the comment from this reel.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      destructive: true,
    })

    if (!confirmed) {
      return
    }

    try {
      const payload = await apiFetch<{ commentId: string; reel: Reel }>(`/reels/${reel.id}/comments/${comment.id}`, {
        method: "DELETE",
      })
      onReelUpdated(payload.reel)
      setCommentsData((current) =>
        current
          ? {
              ...current,
              items: current.items.filter((entry) => entry.id !== payload.commentId),
            }
          : current,
      )
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this comment."))
    }
  }

  async function handleCopyLink() {
    if (reel.visibility !== "PUBLIC") {
      toast.info("Only public reels can be shared outside NotsipBook.")
      return
    }

    try {
      await navigator.clipboard.writeText(getReelUrl(reel.id))
      toast.success("Reel link copied.")
    } catch {
      toast.error("Unable to copy the reel link.")
    }
  }

  async function handleReport() {
    await promptAndReportUser({
      userId: reel.user.id,
      username: reel.user.username,
      entityLabel: "reel",
      contextDetails: [
        "Source: reel action",
        `Reel ID: ${reel.id}`,
        reel.caption ? `Caption: ${reel.caption.slice(0, 240)}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    })
  }

  function triggerLikeBurst() {
    setShowLikeBurst(true)
    window.setTimeout(() => setShowLikeBurst(false), 720)
  }

  function pauseForHold() {
    holdTriggeredRef.current = true
    pauseReel()
  }

  function clearHoldTimeout() {
    if (holdTimeoutRef.current) {
      window.clearTimeout(holdTimeoutRef.current)
      holdTimeoutRef.current = null
    }
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    gestureRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    }
    holdTriggeredRef.current = false
    holdTimeoutRef.current = window.setTimeout(() => {
      pauseForHold()
    }, REEL_HOLD_DELAY_MS)
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const deltaX = Math.abs(event.clientX - gestureRef.current.startX)
    const deltaY = Math.abs(event.clientY - gestureRef.current.startY)

    if (deltaX < REEL_TAP_MOVEMENT_THRESHOLD && deltaY < REEL_TAP_MOVEMENT_THRESHOLD) {
      return
    }

    gestureRef.current.moved = true
    clearHoldTimeout()
  }

  function handlePointerUp() {
    clearHoldTimeout()

    if (gestureRef.current.moved) {
      gestureRef.current.moved = false
      if (holdTriggeredRef.current) {
        holdTriggeredRef.current = false
        void playReel()
      }
      return
    }

    if (holdTriggeredRef.current) {
      holdTriggeredRef.current = false
      void playReel()
      return
    }

    const now = Date.now()
    if (now - lastTapRef.current < 280) {
      if (tapTimeoutRef.current) {
        window.clearTimeout(tapTimeoutRef.current)
        tapTimeoutRef.current = null
      }

      lastTapRef.current = 0
      triggerLikeBurst()
      if (!reel.liked) {
        void handleLike()
      }
      return
    }

    lastTapRef.current = now
    tapTimeoutRef.current = window.setTimeout(() => {
      toggleMuted()
      tapTimeoutRef.current = null
    }, 240)
  }

  function handlePointerCancel() {
    clearHoldTimeout()
    gestureRef.current.moved = false
    if (holdTriggeredRef.current) {
      holdTriggeredRef.current = false
      void playReel()
    }
  }

  return (
    <div
      ref={ref}
      className={cn(
        "grid h-full w-full md:grid-cols-[minmax(0,29rem)_minmax(18rem,24rem)] md:gap-5",
        highlighted && "rounded-[2rem] ring-2 ring-primary/60 ring-offset-2 ring-offset-background",
      )}
    >
      <div className="relative h-full overflow-hidden rounded-[2rem] border border-border/60 bg-[#04070f] shadow-[0_30px_80px_rgba(2,6,23,0.24)]">
        <button
          type="button"
          className="relative flex h-full w-full items-center justify-center overflow-hidden select-none"
          style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onContextMenu={(event) => event.preventDefault()}
        >
          {shouldMountVideo ? (
            <AdaptiveVideo
              ref={videoRef}
              src={resolvedVideoUrl ?? undefined}
              poster={resolvedThumbnailUrl ?? undefined}
              className="h-full w-full object-contain"
              loop={!autoScrollEnabled}
              playsInline
              autoPlay
              controlsList="nodownload noplaybackrate noremoteplayback"
              disablePictureInPicture
              disableRemotePlayback
              draggable={false}
              style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
              onContextMenu={(event) => event.preventDefault()}
              onDragStart={(event) => event.preventDefault()}
              onEnded={handleVideoEnded}
            />
          ) : resolvedThumbnailUrl ? (
            <img
              src={resolvedThumbnailUrl}
              alt={reel.caption || "Reel preview"}
              className="h-full w-full object-contain"
              draggable={false}
            />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(circle_at_center,_rgba(255,255,255,0.14),transparent_32%),linear-gradient(135deg,#030712,#111827)]" />
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/40 to-transparent" />
        </button>

        {!isPlaying && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm">
              <Play className="ml-1 h-8 w-8 fill-white text-white" />
            </div>
          </div>
        )}

        {showLikeBurst && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <Heart className="h-20 w-20 fill-white text-white drop-shadow-[0_0_30px_rgba(0,0,0,0.35)]" />
          </div>
        )}

        <div className="absolute left-4 right-4 top-4 flex items-center justify-between text-white">
          <div className="text-lg font-semibold">Reels</div>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="h-10 w-10 rounded-full bg-black/55 text-white hover:bg-black/70"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              toggleMuted()
            }}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </Button>
        </div>

        <div className="absolute bottom-5 left-4 right-20 text-white md:right-6">
          <div className="mb-3 flex items-center gap-2">
            <button className="flex items-center gap-2 text-left" onClick={() => onOpenProfile(reel.user.id)}>
              <Avatar className="h-9 w-9 border border-white/40">
                <AvatarImage src={reel.user.profilePictureUrl ?? undefined} />
                <AvatarFallback>{reel.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="text-sm font-semibold">@{reel.user.username}</span>
            </button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 rounded-full border-white/50 bg-transparent px-4 text-white hover:bg-white/15"
              onClick={() => void handleFollow()}
              disabled={reel.viewerContext.isOwnAuthor}
            >
              {reel.viewerContext.isOwnAuthor ? "You" : following ? "Following" : "Follow"}
            </Button>
          </div>

          <p className="max-w-sm text-sm text-white/95">{reel.caption}</p>

          <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-white/12 px-3 py-1.5 text-xs text-white/90 backdrop-blur">
            <Music className="h-3.5 w-3.5" />
            <span className="truncate">{reel.music ?? "Original audio"}</span>
          </div>
        </div>

        <div className="absolute bottom-5 right-4 flex flex-col items-center gap-5 text-white">
          <button className="flex flex-col items-center gap-1" onClick={() => void handleLike()}>
            <Heart className={cn("h-7 w-7", reel.liked ? "fill-red-500 text-red-500" : "text-white")} />
            <span className="text-xs font-medium">{formatNumber(reel.likesCount)}</span>
          </button>

          <button className="flex flex-col items-center gap-1" onClick={openComments}>
            <MessageCircle className="h-7 w-7 text-white" />
            <span className="text-xs font-medium">{formatNumber(reel.commentsCount)}</span>
          </button>

          <button className="flex flex-col items-center gap-1" onClick={() => void handleOpenSend()}>
            <Send className="h-7 w-7 text-white" />
            <span className="text-xs font-medium">Send</span>
          </button>

          {!reel.viewerContext.isOwnAuthor && (
            <button className="flex flex-col items-center gap-1" disabled={reposting} onClick={() => void handleRepost()}>
              <Repeat2 className={cn("h-7 w-7", reel.reposted ? "text-emerald-300" : "text-white")} />
              <span className="text-xs font-medium">{formatNumber(reel.repostsCount)}</span>
            </button>
          )}

          <button className="flex flex-col items-center gap-1" onClick={() => void handleShare()}>
            <Share2 className="h-7 w-7 text-white" />
            <span className="text-xs font-medium">{formatNumber(reel.shareCount)}</span>
          </button>

          <button className="flex flex-col items-center gap-1" onClick={() => void handleBookmark()}>
            <Bookmark className={cn("h-7 w-7", reel.bookmarked ? "fill-white text-white" : "text-white")} />
            <span className="text-xs font-medium">{formatNumber(reel.bookmarksCount)}</span>
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="rounded-full p-1">
                <MoreHorizontal className="h-7 w-7 text-white" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onOpenProfile(reel.user.id)}>View profile</DropdownMenuItem>
              {!reel.viewerContext.isOwnAuthor && (
                <DropdownMenuItem onClick={() => void handleFollow()}>{following ? "Unfollow" : "Follow"}</DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => void handleBookmark()}>
                {reel.bookmarked ? "Remove save" : "Save reel"}
              </DropdownMenuItem>
              {!reel.viewerContext.isOwnAuthor && (
                <DropdownMenuItem onClick={() => void handleRepost()}>
                  {reel.reposted ? "Undo repost" : "Repost"}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => void handleOpenSend()}>Send in chat</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleCopyLink()}>Copy link</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleShare()}>Share outside app</DropdownMenuItem>
              {reel.viewerContext.isOwnAuthor && (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  disabled={deletingReel}
                  onClick={() => void handleDeleteReel()}
                >
                  Delete reel
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => void handleReport()}>Report</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <aside className="hidden h-full rounded-[2rem] border border-border/60 bg-card p-5 md:flex md:flex-col">
        <div className="flex items-center gap-3">
          <Avatar className="h-10 w-10">
            <AvatarImage src={reel.user.profilePictureUrl ?? undefined} />
            <AvatarFallback>{reel.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">@{reel.user.username}</div>
            <div className="text-xs text-muted-foreground">{formatNumber(reel.views)} views</div>
          </div>
          {!reel.viewerContext.isOwnAuthor && (
            <Button size="sm" className="rounded-full px-4" onClick={() => void handleFollow()}>
              {following ? "Following" : "Follow"}
            </Button>
          )}
        </div>

        <div className="mt-6 flex items-center gap-4 text-sm">
          <button className="flex items-center gap-2" onClick={() => void handleLike()}>
            <Heart className={cn("h-5 w-5", reel.liked ? "fill-red-500 text-red-500" : "text-foreground")} />
            <span>{reel.likesCount.toLocaleString()}</span>
          </button>
          <button className="flex items-center gap-2" onClick={openComments}>
            <MessageCircle className="h-5 w-5" />
            <span>{reel.commentsCount.toLocaleString()} comments</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 text-sm">
          {!reel.viewerContext.isOwnAuthor ? (
            <button
              className={cn(
                "rounded-2xl border px-3 py-2 text-center transition-colors",
                reel.reposted ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700" : "hover:bg-muted/50",
              )}
              disabled={reposting}
              onClick={() => void handleRepost()}
            >
              <Repeat2 className="mx-auto h-4 w-4" />
              <div className="mt-1 text-xs">{formatNumber(reel.repostsCount)}</div>
            </button>
          ) : (
            <div className="rounded-2xl border px-3 py-2 text-center text-muted-foreground">
              <Repeat2 className="mx-auto h-4 w-4" />
              <div className="mt-1 text-xs">{formatNumber(reel.repostsCount)}</div>
            </div>
          )}
          <button className="rounded-2xl border px-3 py-2 text-center transition-colors hover:bg-muted/50" onClick={() => void handleOpenSend()}>
            <Send className="mx-auto h-4 w-4" />
            <div className="mt-1 text-xs">Send</div>
          </button>
          <button className="rounded-2xl border px-3 py-2 text-center transition-colors hover:bg-muted/50" onClick={() => void handleShare()}>
            <Share2 className="mx-auto h-4 w-4" />
            <div className="mt-1 text-xs">{formatNumber(reel.shareCount)}</div>
          </button>
          <button
            className={cn(
              "rounded-2xl border px-3 py-2 text-center transition-colors hover:bg-muted/50",
              reel.bookmarked && "border-foreground/30 bg-foreground/5",
            )}
            onClick={() => void handleBookmark()}
          >
            <Bookmark className={cn("mx-auto h-4 w-4", reel.bookmarked && "fill-foreground")} />
            <div className="mt-1 text-xs">{formatNumber(reel.bookmarksCount)}</div>
          </button>
        </div>

        <div className="mt-6 rounded-[1.5rem] bg-muted/40 p-4">
          <div className="text-sm font-semibold">Caption</div>
          <p className="mt-2 text-sm text-muted-foreground">{reel.caption}</p>
        </div>

        <div className="mt-4 rounded-[1.5rem] bg-muted/40 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Music className="h-4 w-4" />
            Audio
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{reel.music ?? "Original audio"}</p>
        </div>

        <div className="mt-4 flex-1 rounded-[1.5rem] border border-border/60 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="text-sm font-semibold">Comments</div>
            <Button variant="ghost" size="sm" onClick={openComments}>
              Open
            </Button>
          </div>
          {comments.length > 0 ? (
            <div className="space-y-3 text-sm">
              {comments.slice(-3).map((comment) => (
                <div key={comment.id}>
                  <button className="font-semibold" onClick={() => onOpenProfile(comment.user.id)}>
                    @{comment.user.username}
                  </button>{" "}
                  <span className="text-muted-foreground">{comment.content}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">No comments yet.</div>
          )}
        </div>
      </aside>

      <Dialog open={commentsOpen} onOpenChange={setCommentsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Reel comments</DialogTitle>
            <DialogDescription>Reply to @{reel.user.username}&apos;s reel without leaving the feed.</DialogDescription>
          </DialogHeader>

          <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1">
            {loadingComments && comments.length === 0 ? (
              <div className="text-sm text-muted-foreground">Loading comments...</div>
            ) : comments.length > 0 ? (
              comments.map((comment) => (
                <div key={comment.id} className="flex gap-3">
                  <button className="shrink-0" onClick={() => onOpenProfile(comment.user.id)}>
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={comment.user.profilePictureUrl ?? undefined} />
                      <AvatarFallback>{comment.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                  </button>
                  <div className="min-w-0 flex-1 rounded-2xl border bg-muted/30 px-3 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <button className="truncate text-sm font-semibold" onClick={() => onOpenProfile(comment.user.id)}>
                        @{comment.user.username}
                      </button>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(comment.createdAt).toLocaleDateString()}
                        </span>
                        {comment.viewerContext?.canDelete && (
                          <button
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => void handleDeleteComment(comment)}
                            aria-label="Delete comment"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 whitespace-pre-wrap break-words text-sm">{comment.content}</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                No comments yet. Start the conversation.
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <Input
              value={commentDraft}
              onChange={(event) => setCommentDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault()
                  void handleSubmitComment()
                }
              }}
              placeholder="Write a comment"
            />
            <Button onClick={() => void handleSubmitComment()} disabled={!commentDraft.trim() || submittingComment}>
              Post
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send reel</DialogTitle>
            <DialogDescription>Choose a chat. The message opens this reel directly inside the Feed tab.</DialogDescription>
          </DialogHeader>

          <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
            {loadingSendTargets ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading chats...
              </div>
            ) : sendTargets.length > 0 ? (
              sendTargets.map((chat) => (
                <button
                  key={chat.id}
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border px-3 py-3 text-left transition-colors hover:bg-muted/50"
                  onClick={() => void handleSendToChat(chat.id)}
                  disabled={Boolean(sendingToChatId)}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{getChatTargetLabel(chat)}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {chat.members
                        .slice(0, 3)
                        .map((member) => `@${member.user.username}`)
                        .join(", ")}
                    </div>
                  </div>
                  {sendingToChatId === chat.id ? (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  ) : (
                    <Send className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
              ))
            ) : (
              <div className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                No chats are available yet.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function Reels({ autoScrollEnabled }: { autoScrollEnabled: boolean }) {
  const { openUserPreview, focusedReelId, clearFocusedReel } = useAppShell()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const entrySequenceRef = useRef(0)
  const isMountedRef = useRef(true)
  const loadingMoreRef = useRef(false)
  const nextPageRef = useRef(1)
  const hasNextPageRef = useRef(true)
  const loadedReelsRef = useRef<Reel[]>([])
  const pendingNewReelsRef = useRef<Reel[]>([])
  const displayEntriesRef = useRef<ReelFeedEntry[]>([])

  const [displayEntries, setDisplayEntries] = useState<ReelFeedEntry[]>([])
  const [loadedReels, setLoadedReels] = useState<Reel[]>([])
  const [pendingNewReels, setPendingNewReels] = useState<Reel[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeEntryIndex, setActiveEntryIndex] = useState(0)

  useEffect(() => {
    loadedReelsRef.current = loadedReels
  }, [loadedReels])

  useEffect(() => {
    pendingNewReelsRef.current = pendingNewReels
  }, [pendingNewReels])

  useEffect(() => {
    displayEntriesRef.current = displayEntries
  }, [displayEntries])

  useEffect(() => {
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const buildEntries = useCallback((reels: Reel[]) => {
    return reels.map((reel) => ({
      key: `reel-${entrySequenceRef.current += 1}-${reel.id}`,
      reel,
    }))
  }, [])

  const replaceReelEverywhere = useCallback((nextReel: Reel) => {
    setLoadedReels((current) => current.map((reel) => (reel.id === nextReel.id ? nextReel : reel)))
    setPendingNewReels((current) => current.map((reel) => (reel.id === nextReel.id ? nextReel : reel)))
    setDisplayEntries((current) =>
      current.map((entry) => (entry.reel.id === nextReel.id ? { ...entry, reel: nextReel } : entry)),
    )
  }, [])

  const removeReelEverywhere = useCallback((reelId: string) => {
    setLoadedReels((current) => current.filter((reel) => reel.id !== reelId))
    setPendingNewReels((current) => current.filter((reel) => reel.id !== reelId))
    setDisplayEntries((current) => current.filter((entry) => entry.reel.id !== reelId))
    mutateApiResourceCachesMatching<ReelsFeedPayload>(
      (path) => path.startsWith("/reels/feed"),
      (_path, current) =>
        current
          ? {
              ...current,
              items: current.items.filter((reel) => reel.id !== reelId),
              meta: {
                ...current.meta,
                total: Math.max(0, current.meta.total - 1),
              },
            }
          : current,
    )
  }, [])

  useEffect(() => {
    return subscribeToFeedLikeSync((detail) => {
      if (detail.entity !== "reel" || !detail.item || typeof detail.item !== "object" || !("id" in detail.item)) {
        return
      }

      replaceReelEverywhere((detail.item as Reel))
    })
  }, [replaceReelEverywhere])

  const patchAuthorFollowState = useCallback((authorId: string, isFollowing: boolean) => {
    const updateReel = (reel: Reel) =>
      reel.user.id !== authorId || reel.viewerContext.isOwnAuthor
        ? reel
        : {
            ...reel,
            viewerContext: {
              ...reel.viewerContext,
              isFollowingAuthor: isFollowing,
            },
          }

    setLoadedReels((current) => current.map(updateReel))
    setPendingNewReels((current) => current.map(updateReel))
    setDisplayEntries((current) =>
      current.map((entry) => ({
        ...entry,
        reel: updateReel(entry.reel),
      })),
    )
  }, [])

  const applyFeedPage = useCallback((payload: ReelsFeedPayload) => {
    setLoadedReels(payload.items)
    setPendingNewReels([])
    setDisplayEntries(buildEntries(payload.items))
    setActiveEntryIndex(0)
    nextPageRef.current = payload.meta.page + 1
    hasNextPageRef.current = payload.meta.hasNextPage
  }, [buildEntries])

  const fetchPage = useCallback(async (page: number) => {
    const path = getReelsFeedPath(page)
    const payload = await apiFetch<ReelsFeedPayload>(path)
    setApiResourceCache(path, payload)
    return payload
  }, [])

  const appendEntries = useCallback((reels: Reel[]) => {
    if (reels.length === 0) {
      return
    }

    setDisplayEntries((current) => [...current, ...buildEntries(reels)])
  }, [buildEntries])

  const appendRecycledBatch = useCallback(() => {
    const source = loadedReelsRef.current
    if (source.length === 0) {
      return
    }

    const lastDisplayedReel = displayEntriesRef.current[displayEntriesRef.current.length - 1]?.reel ?? null
    const recycledBatch = shuffleReels(source, lastDisplayedReel)
    appendEntries(recycledBatch)
  }, [appendEntries])

  const appendNextReelBatch = useCallback(async () => {
    if (loadingMoreRef.current) {
      return
    }

    loadingMoreRef.current = true
    setLoadingMore(true)

    try {
      if (pendingNewReelsRef.current.length > 0) {
        const nextBatch = [...pendingNewReelsRef.current]
        setPendingNewReels([])
        appendEntries(nextBatch)
        return
      }

      if (hasNextPageRef.current) {
        let unseenBatch: Reel[] = []

        while (hasNextPageRef.current && unseenBatch.length === 0) {
          const payload = await fetchPage(nextPageRef.current)
          const unseenIds = new Set(loadedReelsRef.current.map((reel) => reel.id))
          unseenBatch = payload.items.filter((reel) => !unseenIds.has(reel.id))

          if (payload.items.length > 0) {
            setLoadedReels((current) => mergeUniqueReels(current, payload.items))
          }

          nextPageRef.current = payload.meta.page + 1
          hasNextPageRef.current = payload.meta.hasNextPage
        }

        if (unseenBatch.length > 0) {
          appendEntries(unseenBatch)
          return
        }
      }

      appendRecycledBatch()
    } catch (nextError) {
      toast.error(getUserFacingErrorMessage(nextError, "Unable to load more reels."))
    } finally {
      loadingMoreRef.current = false
      if (isMountedRef.current) {
        setLoadingMore(false)
      }
    }
  }, [appendEntries, appendRecycledBatch, fetchPage])

  const loadInitialFeed = useCallback(async () => {
    const cachedPayload = getApiResourceCache<ReelsFeedPayload>(getReelsFeedPath(1))
    if (cachedPayload && displayEntriesRef.current.length === 0) {
      applyFeedPage(cachedPayload)
      setLoading(false)
    } else {
      setLoading(true)
    }
    setError(null)

    try {
      const payload = await fetchPage(1)
      if (!isMountedRef.current) {
        return
      }

      applyFeedPage(payload)
    } catch (nextError) {
      if (!isMountedRef.current) {
        return
      }

      if (!cachedPayload) {
        setError(getUserFacingErrorMessage(nextError, "Unable to load reels."))
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false)
      }
    }
  }, [applyFeedPage, fetchPage])

  useEffect(() => {
    void loadInitialFeed()
  }, [loadInitialFeed])

  useEffect(() => {
    if (!focusedReelId || (loading && displayEntriesRef.current.length === 0)) {
      return
    }

    const existingIndex = displayEntriesRef.current.findIndex((entry) => entry.reel.id === focusedReelId)
    if (existingIndex >= 0) {
      setActiveEntryIndex(existingIndex)
      window.requestAnimationFrame(() => {
        document.getElementById(`reel-${focusedReelId}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
        clearFocusedReel()
      })
      return
    }

    let cancelled = false
    apiFetch<{ reel: Reel }>(`/reels/${focusedReelId}`)
      .then((payload) => {
        if (cancelled) {
          return
        }

        setLoadedReels((current) => mergeUniqueReels(current, [payload.reel]))
        setPendingNewReels((current) => current.filter((reel) => reel.id !== payload.reel.id))
        setDisplayEntries((current) => {
          if (current.some((entry) => entry.reel.id === payload.reel.id)) {
            return current
          }

          return [...buildEntries([payload.reel]), ...current]
        })
        setActiveEntryIndex(0)
        window.requestAnimationFrame(() => {
          scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })
          clearFocusedReel()
        })
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(getUserFacingErrorMessage(error, "Unable to open this reel."))
          clearFocusedReel()
        }
      })

    return () => {
      cancelled = true
    }
  }, [buildEntries, clearFocusedReel, displayEntries.length, focusedReelId, loading])

  const refreshFirstPage = useCallback(async () => {
    if (!canRunBackgroundRefresh()) {
      return
    }

    try {
      const payload = await fetchPage(1)
      if (!isMountedRef.current) {
        return
      }

      setLoadedReels((current) => mergeUniqueReels(current, payload.items))
      const existingIds = new Set([
        ...loadedReelsRef.current.map((reel) => reel.id),
        ...pendingNewReelsRef.current.map((reel) => reel.id),
      ])
      const newReels = payload.items.filter((reel) => !existingIds.has(reel.id))

      if (newReels.length > 0) {
        setPendingNewReels((current) => mergeUniqueReels(current, newReels))
      }
    } catch {
      // Keep the active reel sequence going even if the refresh misses.
    }
  }, [fetchPage])

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void refreshFirstPage()
    }, getAdaptiveBackgroundRefreshInterval(REELS_POLL_INTERVAL_MS))
    const unsubscribeResumeRefresh = subscribeToBackgroundRefreshResume(refreshFirstPage)

    return () => {
      window.clearInterval(intervalId)
      unsubscribeResumeRefresh()
    }
  }, [refreshFirstPage])

  const updateActiveEntryIndex = useCallback(() => {
    const container = scrollRef.current
    if (!container) {
      return
    }

    const containerCenter = container.scrollTop + container.clientHeight / 2
    let bestIndex = 0
    let bestDistance = Number.POSITIVE_INFINITY

    Array.from(container.children).forEach((child, index) => {
      const element = child as HTMLElement
      if (!element.id.startsWith("reel-")) {
        return
      }

      const childCenter = element.offsetTop + element.offsetHeight / 2
      const distance = Math.abs(childCenter - containerCenter)
      if (distance < bestDistance) {
        bestDistance = distance
        bestIndex = index
      }
    })

    setActiveEntryIndex((current) => (current === bestIndex ? current : bestIndex))
  }, [])

  const handleScroll = useCallback(() => {
    const container = scrollRef.current
    if (!container || loadingMoreRef.current) {
      return
    }

    updateActiveEntryIndex()
    const remainingDistance = container.scrollHeight - container.scrollTop - container.clientHeight
    if (remainingDistance <= container.clientHeight * 1.5) {
      void appendNextReelBatch()
    }
  }, [appendNextReelBatch, updateActiveEntryIndex])

  useEffect(() => {
    const frameId = window.requestAnimationFrame(updateActiveEntryIndex)
    return () => window.cancelAnimationFrame(frameId)
  }, [displayEntries.length, updateActiveEntryIndex])

  useEffect(() => {
    warmMediaCacheBatch(
      displayEntries
        .slice(activeEntryIndex, activeEntryIndex + 5)
        .flatMap((entry) => [entry.reel.thumbnailUrl, entry.reel.videoUrl]),
    )
  }, [activeEntryIndex, displayEntries])

  useEffect(() => {
    const container = scrollRef.current
    if (!container || loading || loadingMoreRef.current || displayEntries.length === 0) {
      return
    }

    if (container.scrollHeight <= container.clientHeight * 1.2) {
      void appendNextReelBatch()
    }
  }, [appendNextReelBatch, displayEntries.length, loading])

  const handleReelUpdated = useCallback((nextReel: Reel) => {
    replaceReelEverywhere(nextReel)
  }, [replaceReelEverywhere])

  const handleReelDeleted = useCallback((reelId: string) => {
    removeReelEverywhere(reelId)
  }, [removeReelEverywhere])

  const statusLabel = useMemo(() => {
    if (pendingNewReels.length > 0) {
      return `${pendingNewReels.length} new reel${pendingNewReels.length === 1 ? "" : "s"} ready next`
    }

    if (loadingMore) {
      return "Loading more reels..."
    }

    return "Reels will keep cycling as you scroll."
  }, [loadingMore, pendingNewReels.length])

  if (loading && displayEntries.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center bg-background">
        <div className="text-sm text-muted-foreground">Loading reels...</div>
      </div>
    )
  }

  if (!loading && error && displayEntries.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center bg-background px-6 text-center">
        <div>
          <div className="text-base font-semibold">Unable to load reels</div>
          <div className="mt-2 text-sm text-muted-foreground">{error}</div>
          <Button className="mt-4" onClick={() => void loadInitialFeed()}>
            Retry
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      ref={scrollRef}
      className="flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain bg-background px-0 md:px-6"
      onScroll={handleScroll}
    >
      {displayEntries.map((entry, index) => (
        <div
          key={entry.key}
          id={`reel-${entry.reel.id}`}
          data-reel-slide
          className="flex h-full w-full snap-start snap-always items-center justify-center px-0 py-2 md:px-1 md:py-3"
        >
          <div className="h-full w-full max-w-[72rem]">
            <ReelCard
              reel={entry.reel}
              highlighted={focusedReelId === entry.reel.id}
              shouldMountVideo={Math.abs(index - activeEntryIndex) <= 1}
              autoScrollEnabled={autoScrollEnabled}
              onReelUpdated={handleReelUpdated}
              onReelDeleted={handleReelDeleted}
              onAuthorFollowStateChange={patchAuthorFollowState}
              onOpenProfile={openUserPreview}
              onHighlightConsumed={clearFocusedReel}
            />
          </div>
        </div>
      ))}

      <div className="flex justify-center px-4 pb-6 pt-2 text-xs text-muted-foreground">{statusLabel}</div>
    </div>
  )
}
