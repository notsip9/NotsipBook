"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Bookmark, ChevronLeft, ChevronRight, Heart, Loader2, MessageCircle, MoreHorizontal, Repeat2, Send, Share2, Trash2, Volume2, VolumeX } from "lucide-react"
import { cn } from "@/lib/utils"
import { buildPublicPostUrl, getFeedDeepLinkUrl } from "@/lib/public-share-url"
import { ApiError, apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { mutateApiResourceCachesMatching, useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { claimSharedFeedPlayback, releaseSharedFeedPlayback, useSharedFeedAudio } from "./shared-feed-audio"
import { promptAndReportUser } from "@/lib/moderation/report-user"
import { openConfirmDialog } from "@/components/providers/interaction-provider"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { UpdatesCarousel } from "./updates-carousel"
import { syncFollowStateAcrossFeedCaches } from "@/lib/social/follow-cache"
import { enqueueQueuedFeedLikeToggle, toggleLikeState } from "@/lib/social/engagement-queue"
import { AdaptiveVideo } from "@/components/media/adaptive-video"
import { useMediaAccessUrl } from "@/lib/api/use-media-access-url"
import {
  canRunBackgroundRefresh,
  getAdaptiveBackgroundRefreshInterval,
  subscribeToBackgroundRefreshResume,
} from "@/lib/performance/background-refresh"

const POSTS_POLL_INTERVAL_MS = 120000

interface Post {
  id: string
  caption: string
  media?: Array<{
    id: string
    url: string
    thumbnailUrl: string | null
    type: "IMAGE" | "VIDEO"
    position: number
  }>
  mediaUrl: string | null
  mediaThumbnailUrl: string | null
  mediaType: "TEXT" | "IMAGE" | "VIDEO"
  visibility: "PUBLIC" | "FRIENDS_ONLY" | "PRIVATE"
  shareCount: number
  likesCount: number
  commentsCount: number
  bookmarksCount: number
  repostsCount: number
  liked: boolean
  bookmarked: boolean
  reposted: boolean
  createdAt: string
  comments: PostComment[]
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

interface PostComment {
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

function formatPostTimestamp(value: string) {
  const date = new Date(value)
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function getPostUrl(postId: string) {
  return buildPublicPostUrl(postId)
}

function getPostChatUrl(post: Post) {
  return post.visibility === "PUBLIC" ? getPostUrl(post.id) : getFeedDeepLinkUrl("p", post.id)
}

function buildSharedPostMessage(post: Post) {
  const caption = post.caption.trim()
  return [
    `Shared a post from @${post.user.username}`,
    caption ? `"${caption.slice(0, 180)}${caption.length > 180 ? "..." : ""}"` : null,
    getPostChatUrl(post),
  ]
    .filter(Boolean)
    .join("\n")
}

function getLikesLabel(post: Post) {
  if (post.likesCount <= 0) {
    return "Be the first to like this"
  }

  return `${post.likesCount.toLocaleString()} ${post.likesCount === 1 ? "like" : "likes"}`
}

function getChatTargetLabel(chat: ChatTarget) {
  return chat.type === "PRIVATE" ? chat.name : `${chat.name} (${chat.type.toLowerCase()})`
}

function PostCard({
  post,
  highlighted,
  autoScrollEnabled,
  onPostUpdated,
  onPostDeleted,
  onOpenProfile,
  onHighlightConsumed,
}: {
  post: Post
  highlighted: boolean
  autoScrollEnabled: boolean
  onPostUpdated: (post: Post) => void
  onPostDeleted: (postId: string) => void
  onOpenProfile: (userId: string) => void
  onHighlightConsumed: () => void
}) {
  const ref = useRef<HTMLElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const tapTimeoutRef = useRef<number | null>(null)
  const lastTapRef = useRef(0)
  const [expandedCaption, setExpandedCaption] = useState(false)
  const [showLikeBurst, setShowLikeBurst] = useState(false)
  const [isVideoPlaying, setIsVideoPlaying] = useState(false)
  const [activeMediaIndex, setActiveMediaIndex] = useState(0)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [commentDraft, setCommentDraft] = useState("")
  const [submittingComment, setSubmittingComment] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [sendTargets, setSendTargets] = useState<ChatTarget[]>([])
  const [loadingSendTargets, setLoadingSendTargets] = useState(false)
  const [sendingToChatId, setSendingToChatId] = useState<string | null>(null)
  const [reposting, setReposting] = useState(false)
  const [deletingPost, setDeletingPost] = useState(false)
  const { muted, toggleMuted } = useSharedFeedAudio()
  const {
    data: commentsData,
    loading: loadingComments,
    refresh: refreshComments,
    setData: setCommentsData,
  } = useApiResource<{ items: PostComment[] }>(`/posts/${post.id}/comments?limit=100`, {
    enabled: commentsOpen,
  })
  const comments = commentsData?.items ?? post.comments
  const following = post.viewerContext.isFollowingAuthor
  const mediaItems = useMemo(
    () =>
      post.media?.length
        ? [...post.media].sort((left, right) => left.position - right.position)
        : post.mediaUrl
          ? [
              {
                id: `legacy-${post.id}`,
                url: post.mediaUrl,
                thumbnailUrl: post.mediaThumbnailUrl,
                type: post.mediaType === "VIDEO" ? ("VIDEO" as const) : ("IMAGE" as const),
                position: 0,
              },
            ]
          : [],
    [post.id, post.media, post.mediaThumbnailUrl, post.mediaType, post.mediaUrl],
  )
  const activeMedia = mediaItems[activeMediaIndex] ?? mediaItems[0] ?? null
  const resolvedActiveMediaUrl = useMediaAccessUrl(activeMedia?.url)
  const resolvedActiveThumbnailUrl = useMediaAccessUrl(activeMedia?.thumbnailUrl)

  const playPostVideo = useCallback(async () => {
    if (!videoRef.current) {
      return
    }

    claimSharedFeedPlayback(post.id, videoRef.current)
    await videoRef.current.play().catch(() => undefined)
    setIsVideoPlaying(!videoRef.current.paused)
  }, [post.id])

  const pausePostVideo = useCallback(() => {
    if (!videoRef.current) {
      return
    }

    videoRef.current.pause()
    releaseSharedFeedPlayback(post.id, videoRef.current)
    setIsVideoPlaying(false)
  }, [post.id])

  const handleVideoEnded = useCallback(() => {
    if (!autoScrollEnabled) {
      return
    }

    const card = ref.current
    if (!card) {
      return
    }

    const rect = card.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const visibleHeight = Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0)
    if (visibleHeight < Math.min(rect.height, viewportHeight) * 0.55) {
      return
    }

    const nextCard = card.nextElementSibling
    if (nextCard instanceof HTMLElement) {
      nextCard.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, [autoScrollEnabled])

  useEffect(() => {
    if (!highlighted || !ref.current) {
      return
    }

    ref.current.scrollIntoView({ behavior: "smooth", block: "center" })
    onHighlightConsumed()
  }, [highlighted, onHighlightConsumed])

  useEffect(() => {
    if (activeMedia?.type !== "VIDEO" || !videoRef.current) {
      return
    }

    const video = videoRef.current
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
          void playPostVideo()
          return
        }

        pausePostVideo()
      },
      {
        threshold: [0.3, 0.6, 0.9],
      },
    )

    observer.observe(video)
    return () => {
      observer.disconnect()
      releaseSharedFeedPlayback(post.id, video)
    }
  }, [activeMedia?.type, activeMedia?.url, pausePostVideo, playPostVideo, post.id])

  useEffect(() => {
    setActiveMediaIndex(0)
  }, [post.id])

  useEffect(() => {
    if (!videoRef.current) {
      return
    }

    videoRef.current.muted = muted
    videoRef.current.defaultMuted = muted
    if (!muted && isVideoPlaying) {
      void playPostVideo()
    }
  }, [isVideoPlaying, muted, playPostVideo])

  useEffect(() => {
    if (!videoRef.current) {
      return
    }

    const video = videoRef.current
    const handlePlay = () => {
      claimSharedFeedPlayback(post.id, video)
      setIsVideoPlaying(true)
    }
    const handlePause = () => {
      releaseSharedFeedPlayback(post.id, video)
      setIsVideoPlaying(false)
    }

    video.addEventListener("play", handlePlay)
    video.addEventListener("pause", handlePause)
    video.addEventListener("ended", handlePause)

    return () => {
      video.removeEventListener("play", handlePlay)
      video.removeEventListener("pause", handlePause)
      video.removeEventListener("ended", handlePause)
    }
  }, [post.id])

  useEffect(() => {
    const currentVideo = videoRef.current

    return () => {
      if (tapTimeoutRef.current) {
        window.clearTimeout(tapTimeoutRef.current)
      }
      if (currentVideo) {
        releaseSharedFeedPlayback(post.id, currentVideo)
      }
    }
  }, [post.id])

  async function handleLike() {
    const optimisticPost = toggleLikeState(post)
    onPostUpdated(optimisticPost)

    try {
      const payload = await apiFetch<{ post: Post }>(`/posts/${post.id}/like`, {
        method: "POST",
      })
      onPostUpdated(payload.post)
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        enqueueQueuedFeedLikeToggle("post", post.id)
        toast("Like queued. It will sync when the connection comes back.")
        return
      }

      onPostUpdated(post)
      toast.error(getUserFacingErrorMessage(error, "Unable to update this post right now."))
    }
  }

  async function handleBookmark() {
    try {
      const payload = await apiFetch<{ post: Post }>(`/posts/${post.id}/bookmark`, {
        method: "POST",
      })
      onPostUpdated(payload.post)
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to save this post."))
    }
  }

  async function handleFollow() {
    if (post.viewerContext.isOwnAuthor) {
      return
    }

    if (following) {
      await apiFetch("/unfollow", {
        method: "DELETE",
        body: { userId: post.user.id },
      })
      syncFollowStateAcrossFeedCaches(post.user.id, false)
      toast.success("Unfollowed.")
      return
    }

    await apiFetch("/follow", {
      method: "POST",
      body: { userId: post.user.id },
    })
    syncFollowStateAcrossFeedCaches(post.user.id, true)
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
      const payload = await apiFetch<{ comment: PostComment; post: Post }>(`/posts/${post.id}/comment`, {
        method: "POST",
        body: { content },
      })
      onPostUpdated(payload.post)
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

  async function handleShare() {
    if (post.visibility !== "PUBLIC") {
      toast.info("Only public posts can be shared outside NotsipBook.")
      return
    }

    const url = getPostUrl(post.id)

    try {
      if (navigator.share) {
        await navigator.share({
          title: `Post from @${post.user.username}`,
          text: post.caption || `Check out this post from @${post.user.username}.`,
          url,
        })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success("Post link copied.")
      }

      const payload = await apiFetch<{ post: Post }>(`/posts/${post.id}/share`, {
        method: "POST",
      })
      onPostUpdated(payload.post)
    } catch (error) {
      if ((error as Error | undefined)?.name !== "AbortError") {
        toast.error("Unable to share this post.")
      }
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
          content: buildSharedPostMessage(post),
          metadata: {
            sharedPostId: post.id,
            sharedPostAuthorId: post.user.id,
            sharedPostAuthorUsername: post.user.username,
            sharedPostCaption: post.caption,
            sharedPostMediaType: post.mediaType,
            sharedPostMediaUrl: post.mediaUrl,
            sharedPostThumbnailUrl: post.mediaThumbnailUrl,
          },
        },
      })
      const payload = await apiFetch<{ post: Post }>(`/posts/${post.id}/share`, {
        method: "POST",
      })
      onPostUpdated(payload.post)
      toast.success("Post sent.")
      setSendOpen(false)
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to send this post."))
    } finally {
      setSendingToChatId(null)
    }
  }

  async function handleRepost() {
    if (reposting || post.viewerContext.isOwnAuthor) {
      return
    }

    setReposting(true)
    try {
      const payload = await apiFetch<{ post: Post; reposted: boolean }>(`/posts/${post.id}/repost`, {
        method: "POST",
      })
      onPostUpdated(payload.post)
      toast.success(payload.reposted ? "Reposted to your network." : "Repost removed.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to repost this."))
    } finally {
      setReposting(false)
    }
  }

  async function handleDeletePost() {
    if (!post.viewerContext.isOwnAuthor || deletingPost) {
      return
    }

    const confirmed = await openConfirmDialog({
      title: "Delete this post?",
      description: "This removes the post, comments, likes, bookmarks, reposts, and its uploaded media from the feed.",
      confirmLabel: "Delete post",
      cancelLabel: "Keep post",
      destructive: true,
    })

    if (!confirmed) {
      return
    }

    setDeletingPost(true)
    try {
      await apiFetch(`/posts/${post.id}`, {
        method: "DELETE",
      })
      onPostDeleted(post.id)
      toast.success("Post deleted.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this post."))
    } finally {
      setDeletingPost(false)
    }
  }

  async function handleDeleteComment(comment: PostComment) {
    if (!comment.viewerContext?.canDelete) {
      return
    }

    const confirmed = await openConfirmDialog({
      title: "Delete comment?",
      description: "This removes the comment from this post.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      destructive: true,
    })

    if (!confirmed) {
      return
    }

    try {
      const payload = await apiFetch<{ commentId: string; post: Post }>(`/posts/${post.id}/comments/${comment.id}`, {
        method: "DELETE",
      })
      onPostUpdated(payload.post)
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
    if (post.visibility !== "PUBLIC") {
      toast.info("Only public posts can be shared outside NotsipBook.")
      return
    }

    try {
      await navigator.clipboard.writeText(getPostUrl(post.id))
      toast.success("Post link copied.")
    } catch {
      toast.error("Unable to copy the post link.")
    }
  }

  async function handleReport() {
    await promptAndReportUser({
      userId: post.user.id,
      username: post.user.username,
      entityLabel: "post",
      contextDetails: [
        "Source: post action",
        `Post ID: ${post.id}`,
        post.caption ? `Caption: ${post.caption.slice(0, 240)}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    })
  }

  function triggerLikeBurst() {
    setShowLikeBurst(true)
    window.setTimeout(() => setShowLikeBurst(false), 720)
  }

  function handleMediaPointerUp() {
    const now = Date.now()
    if (now - lastTapRef.current < 280) {
      if (tapTimeoutRef.current) {
        window.clearTimeout(tapTimeoutRef.current)
        tapTimeoutRef.current = null
      }

      lastTapRef.current = 0
      triggerLikeBurst()
      if (!post.liked) {
        void handleLike()
      }
      return
    }

    lastTapRef.current = now
    if (activeMedia?.type === "VIDEO") {
      tapTimeoutRef.current = window.setTimeout(() => {
        toggleMuted()
        tapTimeoutRef.current = null
      }, 240)
    }
  }

  const captionTooLong = post.caption.length > 150
  const visibleCaption = expandedCaption || !captionTooLong ? post.caption : `${post.caption.slice(0, 150).trimEnd()}…`

  return (
    <article
      ref={ref}
      id={`post-${post.id}`}
      className={cn(
        "overflow-hidden border-b bg-card md:rounded-[2rem] md:border md:shadow-[0_30px_80px_rgba(15,23,42,0.08)]",
        highlighted && "ring-2 ring-primary/60",
      )}
    >
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button className="flex min-w-0 items-center gap-3 text-left" onClick={() => onOpenProfile(post.user.id)}>
            <Avatar className="h-9 w-9">
              <AvatarImage src={post.user.profilePictureUrl ?? undefined} />
              <AvatarFallback>{post.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">@{post.user.username}</div>
            </div>
          </button>

          {!post.viewerContext.isOwnAuthor && (
            <Button
              type="button"
              size="sm"
              variant={following ? "outline" : "default"}
              className="h-8 rounded-full px-4"
              onClick={() => void handleFollow()}
            >
              {following ? "Following" : "Follow"}
            </Button>
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full">
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpenProfile(post.user.id)}>View profile</DropdownMenuItem>
            {!post.viewerContext.isOwnAuthor && (
              <DropdownMenuItem onClick={() => void handleFollow()}>{following ? "Unfollow" : "Follow"}</DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => void handleBookmark()}>
              {post.bookmarked ? "Remove bookmark" : "Save post"}
            </DropdownMenuItem>
            {!post.viewerContext.isOwnAuthor && (
              <DropdownMenuItem onClick={() => void handleRepost()}>
                {post.reposted ? "Undo repost" : "Repost"}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => void handleOpenSend()}>Send in chat</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void handleCopyLink()}>Copy link</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void handleShare()}>Share outside app</DropdownMenuItem>
            {post.viewerContext.isOwnAuthor && (
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                disabled={deletingPost}
                onClick={() => void handleDeletePost()}
              >
                Delete post
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => void handleReport()}>Report</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {activeMedia && (
        <div className="px-3 pb-3 md:px-4">
          <div className="relative overflow-hidden rounded-[1.75rem] border border-border/60 bg-[#f4f4f5] dark:bg-[#04070f]">
            {showLikeBurst && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <Heart className="h-20 w-20 fill-white text-white drop-shadow-[0_0_30px_rgba(0,0,0,0.35)]" />
              </div>
            )}

            <div
              className="relative flex aspect-[4/5] max-h-[70dvh] w-full items-center justify-center overflow-hidden md:max-h-[44rem]"
              style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
              onPointerUp={handleMediaPointerUp}
              onContextMenu={(event) => event.preventDefault()}
            >
              {activeMedia.type === "VIDEO" ? (
                <AdaptiveVideo
                  ref={videoRef}
                  src={resolvedActiveMediaUrl ?? undefined}
                  poster={resolvedActiveThumbnailUrl ?? undefined}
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
              ) : (
                <img
                  src={resolvedActiveMediaUrl ?? undefined}
                  alt={`Post content ${activeMediaIndex + 1} of ${mediaItems.length}`}
                  className="h-full w-full object-contain"
                  draggable={false}
                  style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
                  onContextMenu={(event) => event.preventDefault()}
                  onDragStart={(event) => event.preventDefault()}
                />
              )}

              {activeMedia.type === "VIDEO" && (
                <>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 to-transparent" />
                  <div className="absolute bottom-4 left-4 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white">
                    {muted ? "Tap to unmute" : "Original audio"}
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    className="absolute bottom-4 right-4 z-20 h-10 w-10 rounded-full bg-black/55 text-white hover:bg-black/70"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      toggleMuted()
                    }}
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </Button>
                </>
              )}

              {mediaItems.length > 1 && (
                <>
                  {activeMediaIndex > 0 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      className="absolute left-3 top-1/2 z-20 h-10 w-10 -translate-y-1/2 rounded-full bg-black/55 text-white hover:bg-black/70"
                      aria-label="Previous image"
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        setActiveMediaIndex((current) => Math.max(0, current - 1))
                      }}
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </Button>
                  )}
                  {activeMediaIndex < mediaItems.length - 1 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      className="absolute right-3 top-1/2 z-20 h-10 w-10 -translate-y-1/2 rounded-full bg-black/55 text-white hover:bg-black/70"
                      aria-label="Next image"
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        setActiveMediaIndex((current) => Math.min(mediaItems.length - 1, current + 1))
                      }}
                    >
                      <ChevronRight className="h-5 w-5" />
                    </Button>
                  )}
                  <div className="pointer-events-none absolute right-3 top-3 z-20 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
                    {activeMediaIndex + 1}/{mediaItems.length}
                  </div>
                </>
              )}
            </div>

            {activeMedia.type === "VIDEO" && !isVideoPlaying && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                <div className="rounded-full bg-black/35 px-4 py-2 text-sm text-white backdrop-blur">
                  Video paused
                </div>
              </div>
            )}

            {mediaItems.length > 1 && (
              <div className="absolute inset-x-0 bottom-3 z-20 flex justify-center gap-1.5">
                {mediaItems.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`Show image ${index + 1}`}
                    className={cn(
                      "h-2 rounded-full bg-white shadow-sm transition-all",
                      index === activeMediaIndex ? "w-6" : "w-2 opacity-70",
                    )}
                    onClick={() => setActiveMediaIndex(index)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between px-4 pb-3">
        <div className="flex items-center gap-4">
          <button aria-label={post.liked ? "Unlike post" : "Like post"} onClick={() => void handleLike()} className="transition-transform active:scale-125">
            <Heart className={cn("h-6 w-6", post.liked ? "fill-red-500 text-red-500" : "text-foreground")} />
          </button>
          <button aria-label="Open comments" onClick={openComments}>
            <MessageCircle className="h-6 w-6" />
          </button>
          <button aria-label="Send post in chat" onClick={() => void handleOpenSend()}>
            <Send className="h-6 w-6" />
          </button>
          {!post.viewerContext.isOwnAuthor && (
            <button aria-label={post.reposted ? "Undo repost" : "Repost"} disabled={reposting} onClick={() => void handleRepost()}>
              <Repeat2 className={cn("h-6 w-6", post.reposted ? "text-emerald-600" : "text-foreground")} />
            </button>
          )}
          <button aria-label="Share post" onClick={() => void handleShare()}>
            <Share2 className="h-6 w-6" />
          </button>
        </div>

        <button aria-label={post.bookmarked ? "Remove saved post" : "Save post"} onClick={() => void handleBookmark()}>
          <Bookmark className={cn("h-6 w-6", post.bookmarked ? "fill-foreground" : "")} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 text-sm font-semibold">
        <span>{getLikesLabel(post)}</span>
        {post.commentsCount > 0 && <span>{post.commentsCount.toLocaleString()} comments</span>}
        {post.repostsCount > 0 && <span>{post.repostsCount.toLocaleString()} reposts</span>}
        {post.shareCount > 0 && <span>{post.shareCount.toLocaleString()} shares</span>}
      </div>

      <div className="px-4 pb-2 text-sm">
        <button className="font-semibold" onClick={() => onOpenProfile(post.user.id)}>
          @{post.user.username}
        </button>{" "}
        {visibleCaption}
        {captionTooLong && (
          <button className="ml-1 text-muted-foreground" onClick={() => setExpandedCaption((current) => !current)}>
            {expandedCaption ? "less" : "more"}
          </button>
        )}
      </div>

      {comments.length > 0 && (
        <div className="space-y-1 px-4 pb-2 text-sm">
          {comments.slice(-2).map((comment) => (
            <div key={comment.id} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <button className="font-semibold" onClick={() => onOpenProfile(comment.user.id)}>
                  @{comment.user.username}
                </button>{" "}
                {comment.content}
              </div>
              {comment.viewerContext?.canDelete && (
                <button
                  className="shrink-0 text-xs text-muted-foreground hover:text-destructive"
                  onClick={() => void handleDeleteComment(comment)}
                >
                  Delete
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="px-4 pb-2 text-sm text-muted-foreground">
        <button onClick={openComments}>
          View all {post.commentsCount.toLocaleString()} comments
        </button>
      </div>

      <div className="px-4 pb-4 text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
        {formatPostTimestamp(post.createdAt)}
      </div>

      <Dialog open={commentsOpen} onOpenChange={setCommentsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Comments</DialogTitle>
            <DialogDescription>Join the conversation on @{post.user.username}&apos;s post.</DialogDescription>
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
                          {formatPostTimestamp(comment.createdAt)}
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
            <DialogTitle>Send post</DialogTitle>
            <DialogDescription>Choose an existing conversation and this post will be sent as a chat message.</DialogDescription>
          </DialogHeader>

          <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
            {loadingSendTargets ? (
              <div className="flex items-center gap-2 rounded-2xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading chats...
              </div>
            ) : sendTargets.length > 0 ? (
              sendTargets.map((chat) => (
                <button
                  key={chat.id}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border px-3 py-3 text-left transition hover:bg-muted/60"
                  disabled={Boolean(sendingToChatId)}
                  onClick={() => void handleSendToChat(chat.id)}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{getChatTargetLabel(chat)}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {chat.members.map((member) => `@${member.user.username}`).slice(0, 4).join(", ")}
                    </div>
                  </div>
                  {sendingToChatId === chat.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              ))
            ) : (
              <div className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                No chats available yet. Start a conversation first, then you can send posts there.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </article>
  )
}

export function Posts({ autoScrollEnabled }: { autoScrollEnabled: boolean }) {
  const { focusedPostId, clearFocusedPost, openUserPreview } = useAppShell()
  const { data, setData, refresh } = useApiResource<{ items: Post[] }>("/posts/feed?limit=12")
  const posts = data?.items ?? []

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!canRunBackgroundRefresh()) {
        return
      }

      void refresh()
    }, getAdaptiveBackgroundRefreshInterval(POSTS_POLL_INTERVAL_MS))
    const unsubscribeResumeRefresh = subscribeToBackgroundRefreshResume(refresh)

    return () => {
      window.clearInterval(intervalId)
      unsubscribeResumeRefresh()
    }
  }, [refresh])

  const handlePostUpdated = useCallback(
    (nextPost: Post) => {
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.map((post) => (post.id === nextPost.id ? nextPost : post)),
            }
          : current,
      )
    },
    [setData],
  )

  const handlePostDeleted = useCallback(
    (postId: string) => {
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.filter((post) => post.id !== postId),
            }
          : current,
      )
      mutateApiResourceCachesMatching<{ items: Post[] }>(
        (path) => path.startsWith("/posts/feed") || path.startsWith("/posts/bookmarks/me"),
        (_path, current) =>
          current
            ? {
                ...current,
                items: current.items.filter((post) => post.id !== postId),
              }
            : current,
      )
    },
    [setData],
  )

  return (
    <div className="flex-1 overflow-y-auto bg-background">
      <UpdatesCarousel />
      <div className="mx-auto flex w-full max-w-[46rem] flex-col gap-6 px-0 pb-8 md:px-4 md:pt-6">
        {posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            highlighted={focusedPostId === post.id}
            autoScrollEnabled={autoScrollEnabled}
            onPostUpdated={handlePostUpdated}
            onPostDeleted={handlePostDeleted}
            onOpenProfile={openUserPreview}
            onHighlightConsumed={clearFocusedPost}
          />
        ))}
      </div>
    </div>
  )
}
