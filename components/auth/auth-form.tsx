"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { apiFetch, ApiError } from "@/lib/api/client"
import { warmRuntimeConfig } from "@/lib/api/runtime"
import { type AuthStats, type AuthUser, type RuntimeConfig, useAuth } from "@/components/providers/auth-provider"
import { usePwa } from "@/components/providers/pwa-provider"

type AuthMode = "login" | "register"
type AuthResponse = {
  user: AuthUser
  stats: AuthStats
  runtime: RuntimeConfig
}

export function AuthForm({ mode, nextPath }: { mode: AuthMode; nextPath?: string }) {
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
      router.replace(nextPath || "/")
      router.refresh()
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message)
      } else if (caught instanceof Error) {
        setError(caught.message)
      } else {
        setError("Connection unavailable right now. Try again when your connection is back.")
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto flex min-h-[80vh] max-w-md items-center">
        <Card className="w-full space-y-6 p-6">
          {!secureContext && (
            <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-100">
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Open the secure HTTPS runtime</AlertTitle>
              <AlertDescription>
                Login persistence, realtime calls, and installability only work on a trusted HTTPS URL for this app, such as your HTTPS LAN hostname or IP.
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2 text-center">
            <h1 className="text-2xl font-bold text-primary">NotsipBook</h1>
            <p className="text-sm text-muted-foreground">
              {isLogin ? "Sign in with your internal @notsip.book identity." : "Create your internal @notsip.book identity."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && (
              <>
                <div className="space-y-2">
                  <label htmlFor="auth-username" className="text-sm font-medium">Username</label>
                  <Input
                    id="auth-username"
                    name="username"
                    value={form.username}
                    onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
                    placeholder="user1"
                    autoComplete="username"
                    required
                  />
                  <p className="text-xs text-muted-foreground">Your account becomes `{form.username || "username"}@notsip.book`.</p>
                </div>
                <div className="space-y-2">
                  <label htmlFor="auth-bio" className="text-sm font-medium">Bio</label>
                  <Input
                    id="auth-bio"
                    name="bio"
                    value={form.bio}
                    onChange={(event) => setForm((current) => ({ ...current, bio: event.target.value }))}
                    placeholder="Tell the team who you are"
                    autoComplete="off"
                  />
                </div>
              </>
            )}

            {isLogin && (
              <div className="space-y-2">
                <label htmlFor="auth-identifier" className="text-sm font-medium">Email or username</label>
                <Input
                  id="auth-identifier"
                  name="identifier"
                  value={form.identifier}
                  onChange={(event) => setForm((current) => ({ ...current, identifier: event.target.value }))}
                  placeholder="user1@notsip.book"
                  autoComplete="username"
                  required
                />
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="auth-password" className="text-sm font-medium">Password</label>
              <Input
                id="auth-password"
                name="password"
                type="password"
                value={form.password}
                onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                placeholder="Enter your password"
                autoComplete={isLogin ? "current-password" : "new-password"}
                required
                minLength={8}
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Please wait..." : isLogin ? "Login" : "Create account"}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground">
            {isLogin ? "Need a NotsipBook account?" : "Already have an account?"}{" "}
            <Link href={isLogin ? "/register" : "/login"} className="font-medium text-primary">
              {isLogin ? "Register" : "Login"}
            </Link>
          </p>
        </Card>
      </div>
    </div>
  )
}
