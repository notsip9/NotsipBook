"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BadgeCheck, Building2, GraduationCap, ShieldAlert, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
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
  const destination = nextPath?.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/"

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
      router.replace(destination)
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
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto grid min-h-[84vh] w-full max-w-5xl items-center gap-6 md:grid-cols-[1.05fr_0.95fr]">
        <section className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium text-primary">
            <ShieldCheck className="h-4 w-4" />
            Verified medical community
          </div>
          <div className="space-y-4">
            <h1 className="max-w-2xl text-4xl font-semibold leading-tight text-foreground md:text-5xl">
              Trusted access for clinicians, health-science students, and care institutions.
            </h1>
            <p className="max-w-xl text-base leading-7 text-muted-foreground">
              NotsipBook starts with identity. For the Rwanda pilot, the founder manually reviews RDMC and institutional credentials before verified access expands.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border bg-card p-4">
              <BadgeCheck className="mb-3 h-5 w-5 text-primary" />
              <div className="text-sm font-medium">Credential gated</div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">Manual reviewer approval before trusted status.</div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <GraduationCap className="mb-3 h-5 w-5 text-primary" />
              <div className="text-sm font-medium">Students included</div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">Built for medical and health-science training paths.</div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <Building2 className="mb-3 h-5 w-5 text-primary" />
              <div className="text-sm font-medium">Institutions ready</div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">Hospitals, NGOs, universities, and ministries.</div>
            </div>
          </div>
        </section>

        <Card className="w-full space-y-6 rounded-lg p-6">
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
            <h2 className="text-2xl font-bold text-primary">NotsipBook</h2>
            <p className="text-sm text-muted-foreground">
              {isLogin ? "Sign in to the verified medical workspace." : "Create your NotsipBook identity for manual review."}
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
                    placeholder="Medical student, clinician, pharmacist..."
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
              {loading ? "Please wait..." : isLogin ? "Sign in" : "Create account"}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground">
            {isLogin ? "Need a NotsipBook account?" : "Already have an account?"}{" "}
            <Link href={isLogin ? "/register" : "/login"} className="font-medium text-primary">
              {isLogin ? "Register" : "Login"}
            </Link>
          </p>
          <p className="text-center text-xs text-muted-foreground">
            <Link href="/welcome" className="font-medium hover:text-foreground">
              Product, downloads, and manual
            </Link>
          </p>
        </Card>
      </div>
    </div>
  )
}
