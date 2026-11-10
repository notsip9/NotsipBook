import Link from "next/link";

/**
 * Server-rendered fallback for missing or non-public share links. Kept separate
 * from the interactive public viewers so the 404 response contains the full UI.
 */
export function PublicUnavailable({ kind }: { kind: "post" | "reel" | "page" }) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#05070c] text-white">
      <header className="flex items-center justify-between gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/" className="text-lg font-black tracking-tight text-white">
          NotsipBook
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-full border border-white/25 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
          >
            Log in
          </Link>
          <Link
            href="/register"
            className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-white/90"
          >
            Sign up
          </Link>
        </div>
      </header>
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
