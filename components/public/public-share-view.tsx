"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Heart, MessageCircle, Play, Share2 } from "lucide-react";
import { AdaptiveVideo } from "@/components/media/adaptive-video";
import type { PublicPost, PublicReel } from "@/lib/public-share";

function formatCount(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}m`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  }
  return value.toLocaleString();
}

function PublicTopBar({ loginNext }: { loginNext: string }) {
  return (
    <header className="flex items-center justify-between gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Link href="/" className="text-lg font-black tracking-tight text-white">
        NotsipBook
      </Link>
      <div className="flex items-center gap-2">
        <Link
          href={`/login?next=${encodeURIComponent(loginNext)}`}
          className="rounded-full border border-white/25 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
        >
          Log in
        </Link>
        <Link
          href={`/register?next=${encodeURIComponent(loginNext)}`}
          className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-white/90"
        >
          Sign up
        </Link>
      </div>
    </header>
  );
}

function PublicCta({ path }: { path: string }) {
  return (
    <div className="rounded-[1.5rem] border border-white/12 bg-white/[0.06] p-4 text-center">
      <div className="text-sm font-semibold text-white">Want to see more like this?</div>
      <p className="mt-1 text-xs leading-relaxed text-white/60">
        Create a free account to keep scrolling, follow creators, and share your own posts and reels.
      </p>
      <div className="mt-3 flex gap-2">
        <Link
          href={`/register?next=${encodeURIComponent(path)}`}
          className="flex-1 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90"
        >
          Join NotsipBook
        </Link>
        <Link
          href={`/login?next=${encodeURIComponent(path)}`}
          className="flex-1 rounded-full border border-white/20 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
        >
          Log in
        </Link>
      </div>
    </div>
  );
}

function PublicAuthor({ user }: { user: PublicPost["user"] }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-white/10 text-xs font-bold text-white">
        <span>{user.username.slice(0, 2).toUpperCase()}</span>
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-white">@{user.username}</div>
        <div className="text-[11px] text-white/50">on NotsipBook</div>
      </div>
    </div>
  );
}

export function PublicPostView({ post }: { post: PublicPost }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const media = post.media[activeIndex] ?? post.media[0] ?? null;
  const path = `/p/${post.id}`;

  return (
    <div className="flex min-h-dvh flex-col bg-[#05070c] text-white">
      <PublicTopBar loginNext={path} />
      <main className="mx-auto flex w-full max-w-[34rem] flex-1 flex-col gap-4 px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-4">
        <div className="overflow-hidden rounded-[1.75rem] border border-white/10 bg-black shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
          {media ? (
            <div className="relative flex max-h-[calc(100dvh-15rem)] min-h-[18rem] w-full items-center justify-center bg-black">
              {media.type === "VIDEO" ? (
                <AdaptiveVideo
                  key={media.id}
                  src={media.url}
                  poster={media.thumbnailUrl ?? undefined}
                  className="max-h-[calc(100dvh-15rem)] w-full object-contain"
                  controls
                  playsInline
                  muted
                  loop
                  preload="metadata"
                />
              ) : (
                <img
                  src={media.url}
                  alt={post.caption || `Post by ${post.user.username}`}
                  className="max-h-[calc(100dvh-15rem)] w-full object-contain"
                  draggable={false}
                />
              )}

              {post.media.length > 1 && (
                <>
                  {activeIndex > 0 && (
                    <button
                      type="button"
                      aria-label="Previous media"
                      className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur"
                      onClick={() => setActiveIndex((current) => Math.max(0, current - 1))}
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                  )}
                  {activeIndex < post.media.length - 1 && (
                    <button
                      type="button"
                      aria-label="Next media"
                      className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur"
                      onClick={() => setActiveIndex((current) => Math.min(post.media.length - 1, current + 1))}
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  )}
                  <div className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white/90">
                    {activeIndex + 1}/{post.media.length}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex min-h-[16rem] items-center justify-center px-8 text-center text-base leading-relaxed text-white/90">
              {post.caption || "This post has no media."}
            </div>
          )}
        </div>

        <div className="px-1">
          <PublicAuthor user={post.user} />
          {post.caption && <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/85">{post.caption}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-white/55">
            <span className="flex items-center gap-1.5">
              <Heart className="h-3.5 w-3.5" /> {formatCount(post.likesCount)}
            </span>
            <span className="flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5" /> {formatCount(post.commentsCount)}
            </span>
            <span className="flex items-center gap-1.5">
              <Share2 className="h-3.5 w-3.5" /> {formatCount(post.shareCount)}
            </span>
            <span>{new Date(post.createdAt).toLocaleDateString()}</span>
          </div>
        </div>

        <PublicCta path={path} />
      </main>
    </div>
  );
}

export function PublicReelView({ reel }: { reel: PublicReel }) {
  const path = `/r/${reel.id}`;

  return (
    <div className="flex min-h-dvh flex-col bg-[#05070c] text-white">
      <PublicTopBar loginNext={path} />
      <main className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col gap-4 px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-4">
        <div className="overflow-hidden rounded-[1.75rem] border border-white/10 bg-black shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
          <div className="relative flex max-h-[calc(100dvh-13rem)] min-h-[22rem] w-full items-center justify-center bg-black">
            <AdaptiveVideo
              src={reel.videoUrl}
              poster={reel.thumbnailUrl ?? undefined}
              className="max-h-[calc(100dvh-13rem)] w-full object-contain"
              controls
              playsInline
              autoPlay
              muted
              loop
              preload="metadata"
            />
            <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white/85 backdrop-blur">
              <Play className="h-3 w-3 fill-white" /> Reel
            </div>
          </div>
        </div>

        <div className="px-1">
          <PublicAuthor user={reel.user} />
          {reel.caption && <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/85">{reel.caption}</p>}
          {reel.music && <p className="mt-2 text-xs text-white/55">Audio: {reel.music}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-white/55">
            <span className="flex items-center gap-1.5">
              <Heart className="h-3.5 w-3.5" /> {formatCount(reel.likesCount)}
            </span>
            <span className="flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5" /> {formatCount(reel.commentsCount)}
            </span>
            <span className="flex items-center gap-1.5">
              <Share2 className="h-3.5 w-3.5" /> {formatCount(reel.shareCount)}
            </span>
            <span>{formatCount(reel.views)} views</span>
          </div>
        </div>

        <PublicCta path={path} />
      </main>
    </div>
  );
}

export function PublicUnavailable({ kind }: { kind: "post" | "reel" }) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#05070c] text-white">
      <PublicTopBar loginNext="/" />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="text-2xl font-bold">This {kind} is unavailable</div>
        <p className="mt-3 text-sm leading-relaxed text-white/60">
          The link may be private, deleted, or no longer shareable. Join NotsipBook to discover more posts and reels.
        </p>
        <div className="mt-6 flex w-full gap-2">
          <Link
            href="/register"
            className="flex-1 rounded-full bg-white px-4 py-3 text-sm font-semibold text-black transition hover:bg-white/90"
          >
            Join NotsipBook
          </Link>
          <Link
            href="/login"
            className="flex-1 rounded-full border border-white/20 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            Log in
          </Link>
        </div>
      </main>
    </div>
  );
}
