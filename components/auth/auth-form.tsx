"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight, Loader2, ShieldAlert } from "lucide-react"
import { apiFetch, ApiError } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { warmRuntimeConfig } from "@/lib/api/runtime"
import { type AuthStats, type AuthUser, type RuntimeConfig, useAuth } from "@/components/providers/auth-provider"
import { usePwa } from "@/components/providers/pwa-provider"

type AuthMode = "login" | "register"
type AuthResponse = {
  user: AuthUser
  stats: AuthStats
  runtime: RuntimeConfig
}

export function AuthTerminal({ mode, nextPath }: { mode: AuthMode; nextPath?: string }) {
  const router = useRouter()
  const { applySession, refresh } = useAuth()
  const { secureContext } = usePwa()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    username: "",
    identifier: "",
    password: "",
    bio: "",
  })

  const isLogin = mode === "login"
  const safeNext = nextPath?.startsWith("/") && !nextPath.startsWith("//") ? nextPath : undefined
  const swapHref = `${isLogin ? "/register" : "/login"}${safeNext ? `?next=${encodeURIComponent(safeNext)}` : ""}`

  function defaultDestinationForRole(role: AuthUser["role"]) {
    if (role === "AGENT") {
      return "/agent"
    }
    if (role === "ADMIN" || role === "SUPER_ADMIN") {
      return "/admin"
    }
    if (role === "EMPLOYEE" || role === "MODERATOR") {
      return "/employee"
    }
    return "/"
  }

  useEffect(() => {
    void warmRuntimeConfig().catch(() => undefined)
  }, [])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    try {
      let payload: AuthResponse

      if (isLogin) {
        payload = await apiFetch<AuthResponse>("/auth/login", {
          method: "POST",
          body: {
            identifier: form.identifier,
            password: form.password,
          },
        })
      } else {
        payload = await apiFetch<AuthResponse>("/auth/register", {
          method: "POST",
          body: {
            username: form.username,
            password: form.password,
            bio: form.bio || undefined,
          },
        })
      }

      applySession({
        user: payload.user,
        stats: payload.stats,
        runtimeConfig: payload.runtime,
      })
      void refresh().catch(() => undefined)
      router.replace(safeNext ?? defaultDestinationForRole(payload.user.role))
      router.refresh()
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(getUserFacingErrorMessage(caught, "Unable to sign in right now."))
      } else if (caught instanceof Error) {
        setError(getUserFacingErrorMessage(caught, "Unable to sign in right now."))
      } else {
        setError("Connection unavailable right now. Try again when your connection is back.")
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="nexus-terminal-body">
      {!secureContext && (
        <div className="nexus-warn" role="status">
          <ShieldAlert className="mt-0.5 h-4 w-4 flex-none" />
          <div>
            <div className="font-semibold">Open the secure HTTPS runtime</div>
            <p className="mt-0.5 text-xs leading-5 opacity-80">
              Login persistence, realtime calls, and installability only work on a trusted HTTPS URL for this app.
            </p>
          </div>
        </div>
      )}

      <div>
        <h2 className="text-[22px] font-semibold leading-tight tracking-tight text-white">
          {isLogin ? "Sign in to your account." : "Create your account."}
        </h2>
        <p className="mt-1.5 text-[13px] leading-5 text-white/55">
          {isLogin
            ? "Use your NotsipBook username or @notsip.book handle."
            : "One account per person. No faces, no government ID, no Google sign-in."}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {!isLogin && (
          <>
            <div>
              <label htmlFor="auth-username" className="nexus-label">
                Username
              </label>
              <input
                id="auth-username"
                name="username"
                value={form.username}
                onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
                placeholder="user1"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                className="nexus-input"
              />
              <p className="mt-1.5 text-[11px] text-white/40">
                Your handle:{" "}
                <span className="font-mono text-cyan-300/90">
                  {(form.username.trim() || "username").replace(/^@+/, "")}@notsip.book
                </span>
              </p>
            </div>
            <div>
              <label htmlFor="auth-bio" className="nexus-label">
                Bio <span className="normal-case tracking-normal text-white/30">optional</span>
              </label>
              <input
                id="auth-bio"
                name="bio"
                value={form.bio}
                onChange={(event) => setForm((current) => ({ ...current, bio: event.target.value }))}
                placeholder="Doctor, teacher, trader, student, business owner..."
                autoComplete="off"
                className="nexus-input"
              />
            </div>
          </>
        )}

        {isLogin && (
          <div>
            <label htmlFor="auth-identifier" className="nexus-label">
              Username or NotsipBook handle
            </label>
            <input
              id="auth-identifier"
              name="identifier"
              value={form.identifier}
              onChange={(event) => setForm((current) => ({ ...current, identifier: event.target.value }))}
              placeholder="user1 or user1@notsip.book"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="nexus-input"
            />
          </div>
        )}

        <div>
          <label htmlFor="auth-password" className="nexus-label">
            Password
          </label>
          <input
            id="auth-password"
            name="password"
            type="password"
            value={form.password}
            onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
            placeholder="Enter your password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            required
            minLength={8}
            className="nexus-input"
          />
        </div>

        {error && (
          <div role="alert" className="nexus-error">
            {error}
          </div>
        )}

        <button type="submit" className="nexus-submit" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Please wait...
            </>
          ) : (
            <>
              {isLogin ? "Sign in" : "Create account"}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-5 space-y-2 border-t border-white/10 pt-4 text-center">
        <p className="text-[13px] text-white/55">
          {isLogin ? "Need a NotsipBook account?" : "Already have an account?"}{" "}
          <Link href={swapHref} className="font-semibold text-cyan-300 hover:text-cyan-200">
            {isLogin ? "Register" : "Login"}
          </Link>
        </p>
        <p className="text-[11px] text-white/35">
          <Link href="/welcome" className="hover:text-white/70">
            Product, downloads, and manual
          </Link>
        </p>
      </div>
    </div>
  )
}
