"use client"

import type { ReactNode } from "react"
import { toast } from "sonner"
import { ExternalLink, Film, Globe2, Grid3X3, Lock, Trash2, Users } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { AdaptiveVideo } from "@/components/media/adaptive-video"
import { cn } from "@/lib/utils"
import { apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { mutateApiResourceCachesMatching } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { openConfirmDialog } from "@/components/providers/interaction-provider"
import { DEFAULT_IMAGE_ADJUSTMENTS, type ImageAdjustments, type MediaAspect } from "@/lib/media/editor"
import { getEffectiveFileType } from "@/lib/media/upload-policy"

export type ContentTab = "posts" | "reels" | "archived"
export type Visibility = "PUBLIC" | "FRIENDS_ONLY" | "PRIVATE"
export type StudioStep = "select" | "edit" | "details" | "preview"

export type OwnedPost = {
  id: string
  caption: string
  mediaUrl: string | null
  mediaThumbnailUrl?: string | null
  mediaType: "TEXT" | "IMAGE" | "VIDEO"
  visibility: Visibility
  createdAt: string
  user: {
    id: string
    username: string
  }
}

export type OwnedReel = {
  id: string
  videoUrl: string
  thumbnailUrl?: string | null
  caption: string
  music: string | null
  visibility: Visibility
  createdAt: string
  user: {
    id: string
    username: string
  }
}

export const STUDIO_STEPS: Array<{ id: StudioStep; label: string; description: string }> = [
  { id: "select", label: "Select", description: "Choose the media or start text-first." },
  { id: "edit", label: "Edit", description: "Tune the asset before publishing." },
  { id: "details", label: "Details", description: "Write the caption and audience rules." },
  { id: "preview", label: "Preview", description: "See the final feed or reel result." },
]

export const VISIBILITY_OPTIONS: Array<{ value: Visibility; label: string; description: string }> = [
  { value: "PUBLIC", label: "Public", description: "Visible in the broader feed." },
  { value: "FRIENDS_ONLY", label: "Friends", description: "Only accepted friends can see it." },
  { value: "PRIVATE", label: "Only me", description: "Keep it on your profile only." },
]

export const VISIBILITY_META: Record<Visibility, { label: string; icon: typeof Globe2 }> = {
  PUBLIC: { label: "Public", icon: Globe2 },
  FRIENDS_ONLY: { label: "Friends", icon: Users },
  PRIVATE: { label: "Only me", icon: Lock },
}

export const ASPECT_OPTIONS: Array<{ value: MediaAspect; label: string }> = [
  { value: "original", label: "Original" },
  { value: "square", label: "1:1" },
  { value: "portrait", label: "4:5" },
  { value: "landscape", label: "16:9" },
]

export const POST_FILTER_PRESETS: Array<{ id: string; label: string; adjustments: ImageAdjustments }> = [
  { id: "original", label: "Original", adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS } },
  {
    id: "punch",
    label: "Punch",
    adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS, brightness: 103, contrast: 114, saturation: 122 },
  },
  {
    id: "warm",
    label: "Warm",
    adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS, brightness: 102, contrast: 104, saturation: 114, sepia: 18 },
  },
  {
    id: "mono",
    label: "Mono",
    adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS, contrast: 114, saturation: 0 },
  },
]

export const REEL_SPEED_OPTIONS = [0.5, 1, 1.5, 2]

const ASPECT_CLASSES: Record<MediaAspect, string> = {
  original: "aspect-[4/5]",
  square: "aspect-square",
  portrait: "aspect-[4/5]",
  landscape: "aspect-[16/9]",
}

type OwnedCollectionPayload = {
  items: Array<{ id: string }>
  meta?: {
    total?: number
    [key: string]: unknown
  }
  [key: string]: unknown
}

function removeOwnedItemFromCachedCollections(id: string, pathPrefixes: string[]) {
  mutateApiResourceCachesMatching<OwnedCollectionPayload>(
    (path) => pathPrefixes.some((prefix) => path.startsWith(prefix)),
    (_path, current) =>
      current
        ? {
            ...current,
            items: current.items.filter((item) => item.id !== id),
            meta: current.meta
              ? {
                  ...current.meta,
                  total: typeof current.meta.total === "number" ? Math.max(0, current.meta.total - 1) : current.meta.total,
                }
              : current.meta,
          }
        : current,
  )
}

export function formatContentTime(value: string) {
  return new Date(value).toLocaleString()
}

export function StudioStepRail({
  currentStep,
  onChange,
}: {
  currentStep: StudioStep
  onChange: (step: StudioStep) => void
}) {
  const currentIndex = STUDIO_STEPS.findIndex((step) => step.id === currentStep)

  return (
    <div className="grid gap-2 md:grid-cols-4">
      {STUDIO_STEPS.map((step, index) => {
        const active = currentStep === step.id
        const complete = index < currentIndex

        return (
          <button
            key={step.id}
            type="button"
            onClick={() => onChange(step.id)}
            className={cn(
              "rounded-2xl border px-4 py-3 text-left transition-colors",
              active ? "border-primary bg-primary/10" : "border-border bg-background/70 hover:bg-muted/50",
            )}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span
                className={cn(
                  "inline-flex h-7 w-7 items-center justify-center rounded-full border text-xs",
                  complete ? "border-primary bg-primary text-primary-foreground" : active ? "border-primary text-primary" : "border-border text-muted-foreground",
                )}
              >
                {complete ? "✓" : index + 1}
              </span>
              {step.label}
            </div>
            <div className="mt-2 text-xs text-muted-foreground">{step.description}</div>
          </button>
        )
      })}
    </div>
  )
}

export function StudioActionCard({
  icon,
  title,
  description,
  onClick,
  disabled = false,
}: {
  icon: ReactNode
  title: string
  description: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group rounded-[2rem] border border-border/80 bg-card/80 p-7 text-left transition-transform duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-card disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-[1.35rem] bg-primary/10 text-primary">{icon}</div>
      <div className="mt-8 space-y-3">
        <div className="text-3xl font-semibold tracking-tight text-foreground">{title}</div>
        <p className="max-w-xs text-base leading-8 text-muted-foreground">{description}</p>
      </div>
      <div className="mt-8 inline-flex items-center gap-2 text-sm font-medium text-primary">Open studio</div>
    </button>
  )
}

export function MediaPreview({
  file,
  previewUrl,
  filter,
  aspect = "original",
  fit = "cover",
  rotation = 0,
  className,
  videoClassName,
  muted = false,
}: {
  file: File | null
  previewUrl: string | null
  filter?: string
  aspect?: MediaAspect
  fit?: "contain" | "cover"
  rotation?: number
  className?: string
  videoClassName?: string
  muted?: boolean
}) {
  if (!previewUrl) {
    return (
      <div
        className={cn(
          "flex min-h-80 items-center justify-center rounded-[2rem] border border-dashed bg-muted/40 px-6 text-center text-sm text-muted-foreground",
          className,
        )}
      >
        Select media to start building the preview.
      </div>
    )
  }

  const mediaClassName = cn("h-full w-full", fit === "contain" ? "object-contain bg-black" : "object-cover")

  return (
    <div className={cn("overflow-hidden rounded-[2rem] border bg-muted", ASPECT_CLASSES[aspect], className)}>
      {file && getEffectiveFileType(file).startsWith("video/") ? (
        <video
          src={previewUrl}
          className={cn(mediaClassName, videoClassName)}
          controls
          playsInline
          muted={muted}
          style={{ transform: `rotate(${rotation}deg)` }}
        />
      ) : (
        <img
          src={previewUrl}
          alt="Selected media preview"
          className={mediaClassName}
          style={{ filter, transform: `rotate(${rotation}deg)` }}
        />
      )}
    </div>
  )
}

export function OwnedPostCard({ post, onDeleted }: { post: OwnedPost; onDeleted?: (postId: string) => void | Promise<void> }) {
  const { focusPost } = useAppShell()
  const visibilityMeta = VISIBILITY_META[post.visibility]
  const VisibilityIcon = visibilityMeta.icon

  async function handleDelete() {
    const confirmed = await openConfirmDialog({
      title: "Delete this post?",
      description: "This removes the post, its comments, reactions, saves, reposts, and uploaded media.",
      confirmLabel: "Delete post",
      cancelLabel: "Keep post",
      destructive: true,
    })

    if (!confirmed) {
      return
    }

    try {
      await apiFetch(`/posts/${post.id}`, {
        method: "DELETE",
      })
      removeOwnedItemFromCachedCollections(post.id, ["/posts/feed", "/posts/bookmarks/me"])
      await onDeleted?.(post.id)
      toast.success("Post deleted.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this post."))
    }
  }

  return (
    <Card className="overflow-hidden">
      {post.mediaUrl ? (
        <div className={cn("w-full bg-muted", post.mediaType === "VIDEO" ? "aspect-[4/5]" : "aspect-square")}>
          {post.mediaType === "VIDEO" ? (
            <AdaptiveVideo
              src={post.mediaUrl}
              poster={post.mediaThumbnailUrl ?? undefined}
              className="h-full w-full object-cover"
              controls
              playsInline
              preload="metadata"
            />
          ) : (
            <img src={post.mediaUrl} alt={post.caption || "Post preview"} className="h-full w-full object-cover" />
          )}
        </div>
      ) : (
        <div className="flex aspect-square items-center justify-center bg-muted/40 px-6 text-center text-sm text-muted-foreground">
          Text post
        </div>
      )}

      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <Badge variant="secondary" className="gap-1">
            <VisibilityIcon className="h-3.5 w-3.5" />
            {visibilityMeta.label}
          </Badge>
          <span className="text-xs text-muted-foreground">{formatContentTime(post.createdAt)}</span>
        </div>
        <p className="text-sm leading-6 text-foreground/90">{post.caption || "No caption."}</p>
        <div className="flex items-center gap-2 pt-1">
          <Button type="button" size="sm" variant="outline" className="flex-1 rounded-full" onClick={() => focusPost(post.id)}>
            <ExternalLink className="mr-2 h-4 w-4" />
            Open
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => void handleDelete()}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  )
}

export function OwnedReelCard({ reel, onDeleted }: { reel: OwnedReel; onDeleted?: (reelId: string) => void | Promise<void> }) {
  const { focusReel } = useAppShell()
  const visibilityMeta = VISIBILITY_META[reel.visibility]
  const VisibilityIcon = visibilityMeta.icon

  async function handleDelete() {
    const confirmed = await openConfirmDialog({
      title: "Delete this reel?",
      description: "This removes the reel, its comments, reactions, saves, reposts, and uploaded media.",
      confirmLabel: "Delete reel",
      cancelLabel: "Keep reel",
      destructive: true,
    })

    if (!confirmed) {
      return
    }

    try {
      await apiFetch(`/reels/${reel.id}`, {
        method: "DELETE",
      })
      removeOwnedItemFromCachedCollections(reel.id, ["/reels/feed"])
      await onDeleted?.(reel.id)
      toast.success("Reel deleted.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this reel."))
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="aspect-[9/16] w-full bg-black">
        <AdaptiveVideo
          src={reel.videoUrl}
          poster={reel.thumbnailUrl ?? undefined}
          className="h-full w-full object-cover"
          controls
          playsInline
          preload="metadata"
        />
      </div>
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <Badge variant="secondary" className="gap-1">
            <VisibilityIcon className="h-3.5 w-3.5" />
            {visibilityMeta.label}
          </Badge>
          <span className="text-xs text-muted-foreground">{formatContentTime(reel.createdAt)}</span>
        </div>
        <p className="text-sm leading-6 text-foreground/90">{reel.caption || "No caption."}</p>
        <div className="truncate text-xs text-muted-foreground">{reel.music || "Original audio"}</div>
        <div className="flex items-center gap-2 pt-1">
          <Button type="button" size="sm" variant="outline" className="flex-1 rounded-full" onClick={() => focusReel(reel.id)}>
            <ExternalLink className="mr-2 h-4 w-4" />
            Open
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => void handleDelete()}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  )
}
