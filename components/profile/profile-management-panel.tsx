"use client"

import type { ChangeEvent } from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { Camera, ChevronDown, LogOut, PencilLine, Settings2 } from "lucide-react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useAuth } from "@/components/providers/auth-provider"
import { mutateApiResourceCache, setApiResourceCache } from "@/hooks/use-api-resource"
import { apiFetch, isNetworkConnectionError } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { normalizeMediaUrl, uploadMediaFile } from "@/lib/api/upload-media"
import { VerificationBadge } from "./verification-badge"

function deriveIdentityEmail(username: string) {
  const trimmedUsername = username.trim().toLowerCase()
  return trimmedUsername ? `${trimmedUsername}@notsip.book` : ""
}

function ManagementField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-md bg-primary px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary-foreground">
        {label}
      </div>
      <div className="min-w-0 flex-1 pt-1 text-sm font-medium text-foreground/90">{value}</div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border bg-background/80 px-4 py-3 shadow-sm backdrop-blur">
      <div className="text-lg font-semibold">{value}</div>
      <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
    </div>
  )
}

export function ProfileManagementPanel() {
  const { user, stats, runtimeConfig, applySession, logout } = useAuth()
  const { setSettingsOpen } = useAppShell()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [profilePreviewOpen, setProfilePreviewOpen] = useState(false)
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null)
  const [emailManuallyEdited, setEmailManuallyEdited] = useState(false)
  const [form, setForm] = useState({
    username: "",
    email: "",
    bio: "",
  })

  useEffect(() => {
    if (!user) {
      return
    }

    setForm({
      username: user.username,
      email: user.email,
      bio: user.bio ?? "",
    })
    setEmailManuallyEdited(false)
  }, [user])

  const avatarSrc = useMemo(
    () => (user?.profilePictureUrl ? normalizeMediaUrl(user.profilePictureUrl) : undefined),
    [user?.profilePictureUrl],
  )
  const coverStyle = useMemo(
    () =>
      user?.coverPhotoUrl
        ? {
            backgroundImage: `linear-gradient(135deg, rgba(22,163,74,0.9), rgba(15,23,42,0.82)), url(${normalizeMediaUrl(
              user.coverPhotoUrl,
            )})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }
        : undefined,
    [user?.coverPhotoUrl],
  )

  function handleUsernameChange(nextUsername: string) {
    setForm((current) => ({
      ...current,
      username: nextUsername,
      email: emailManuallyEdited ? current.email : deriveIdentityEmail(nextUsername),
    }))
  }

  async function handleSaveProfile() {
    setSaving(true)
    try {
      const username = form.username.trim()
      const email = (form.email.trim() || deriveIdentityEmail(username)).toLowerCase()

      const payload = await apiFetch<{ user: NonNullable<typeof user>; stats: NonNullable<typeof stats> | null }>("/users/me", {
        method: "PATCH",
        body: {
          username,
          email,
          bio: form.bio.trim() ? form.bio.trim() : null,
        },
      })
      applySession({
        user: payload.user,
        stats: payload.stats ?? stats ?? null,
        runtimeConfig,
      })
      setConnectionNotice(null)
      setApiResourceCache("/users/me", {
        user: payload.user,
        stats: payload.stats ?? stats ?? null,
      })
      mutateApiResourceCache(`/users/${payload.user.id}`, (current: { user: typeof payload.user; stats?: unknown; relationship?: unknown } | null) =>
        current
          ? {
              ...current,
              user: payload.user,
            }
          : current,
      )
      setEditorOpen(false)
      toast.success("Profile updated.")
    } catch (error) {
      if (isNetworkConnectionError(error)) {
        setConnectionNotice("Profile changes need a live connection. Your current profile stays available on this device.")
      } else {
        toast.error(getUserFacingErrorMessage(error, "Unable to update your profile."))
      }
    } finally {
      setSaving(false)
    }
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    setUploadingPhoto(true)
    try {
      const profilePictureUrl = await uploadMediaFile(file, "PROFILE")
      const payload = await apiFetch<{ user: NonNullable<typeof user>; stats: NonNullable<typeof stats> | null }>("/users/me", {
        method: "PATCH",
        body: {
          profilePictureUrl,
        },
      })
      applySession({
        user: payload.user,
        stats: payload.stats ?? stats ?? null,
        runtimeConfig,
      })
      setConnectionNotice(null)
      setApiResourceCache("/users/me", {
        user: payload.user,
        stats: payload.stats ?? stats ?? null,
      })
      mutateApiResourceCache(`/users/${payload.user.id}`, (current: { user: typeof payload.user; stats?: unknown; relationship?: unknown } | null) =>
        current
          ? {
              ...current,
              user: payload.user,
            }
          : current,
      )
      toast.success("Profile photo updated.")
    } catch (error) {
      if (isNetworkConnectionError(error)) {
        setConnectionNotice("Profile photo updates need a live connection. Your saved photo stays unchanged for now.")
      } else {
        toast.error(getUserFacingErrorMessage(error, "Unable to update your profile photo."))
      }
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
      setUploadingPhoto(false)
    }
  }

  if (!user) {
    return null
  }

  return (
    <>
      <Card className="overflow-hidden border-primary/15 shadow-md">
        <div className="relative overflow-hidden border-b">
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,197,94,0.22),transparent_45%),linear-gradient(150deg,rgba(15,23,42,0.95),rgba(34,197,94,0.58))]"
            style={coverStyle}
          />
          <div className="relative space-y-5 px-6 pb-6 pt-6">
            <div className="inline-flex rounded-full bg-background/85 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-primary shadow-sm">
              Profile management panel
            </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end xl:flex-col xl:items-start">
            <div className="relative w-fit">
                <button type="button" className="rounded-full" onClick={() => setProfilePreviewOpen(true)}>
                  <Avatar className="h-32 w-32 border-4 border-background shadow-xl">
                    <AvatarImage src={avatarSrc} />
                    <AvatarFallback className="text-3xl font-semibold">{user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                </button>
                <Button
                  type="button"
                  size="sm"
                  className="absolute -right-4 top-3 h-auto min-h-10 max-w-36 whitespace-normal rounded-md bg-primary px-3 py-2 text-left text-xs leading-4 text-primary-foreground shadow-lg"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto}
                >
                  <Camera className="mr-2 h-3.5 w-3.5" />
                  {uploadingPhoto ? "Updating photo..." : "tap here to change profile"}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => void handlePhotoChange(event)}
                />
              </div>

              <div className="min-w-0 max-w-full flex-1 space-y-2 text-background">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="max-w-full break-all text-3xl font-semibold tracking-tight">@{user.username}</div>
                  <VerificationBadge status={user.verificationStatus} summary={user.verifiedCredentialSummary} />
                </div>
                <div className="max-w-full break-all text-sm text-background/85">{user.email}</div>
                <div className="max-w-md break-words text-sm text-background/85">
                  {user.bio?.trim() || "Keep your account details, privacy, and profile identity organized from one place."}
                </div>
              </div>
            </div>
          </div>
        </div>

        <CardContent className="space-y-6 px-6 pb-6 pt-6">
          {connectionNotice && (
            <div className="rounded-2xl border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
              {connectionNotice}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="Friends" value={stats?.friends ?? 0} />
            <StatCard label="Followers" value={stats?.followers ?? 0} />
            <StatCard label="Following" value={stats?.following ?? 0} />
            <StatCard label="Posts" value={stats?.posts ?? 0} />
            <StatCard label="Reels" value={stats?.reels ?? 0} />
          </div>

          <div className="space-y-4">
            <ManagementField
              label="Verification"
              value={
                user.verificationStatus === "APPROVED"
                  ? user.verifiedCredentialSummary || "Verified"
                  : user.verificationStatus === "PENDING"
                    ? "Under review"
                    : user.verificationStatus === "NEEDS_MORE_INFO"
                      ? "Needs more information"
                      : "Not verified"
              }
            />
            <ManagementField label="Username" value={`@${user.username}`} />
            <ManagementField label="Email" value={user.email} />
            <ManagementField label="Bio" value={user.bio?.trim() || "Add a short bio to make your profile feel more complete."} />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" className="gap-2" onClick={() => setEditorOpen(true)}>
              <PencilLine className="h-4 w-4" />
              Manage profile
            </Button>
            <Button type="button" variant="outline" className="gap-2" onClick={() => setSettingsOpen(true)}>
              <Settings2 className="h-4 w-4" />
              Account settings
            </Button>
            <Button type="button" variant="ghost" className="gap-2 text-destructive" onClick={() => void logout()}>
              <LogOut className="h-4 w-4" />
              Logout
            </Button>
          </div>

          <div className="flex items-center gap-3 border-t pt-4 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            <span>Friends, followers, and requests stay organized on the right</span>
            <ChevronDown className="h-4 w-4" />
          </div>
        </CardContent>
      </Card>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Manage profile</DialogTitle>
            <DialogDescription>Update the identity details that appear across chats, posts, reels, and profile surfaces.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="profile-username">Username</Label>
              <Input
                id="profile-username"
                value={form.username}
                onChange={(event) => handleUsernameChange(event.target.value)}
                placeholder="yourname"
                autoComplete="username"
              />
              <p className="text-xs text-muted-foreground">Your email stays tied to this identity as `username@notsip.book`.</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                type="email"
                value={form.email}
                onChange={(event) => {
                  setEmailManuallyEdited(true)
                  setForm((current) => ({ ...current, email: event.target.value }))
                }}
                placeholder="yourname@notsip.book"
                autoComplete="email"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-bio">Bio</Label>
              <Textarea
                id="profile-bio"
                rows={4}
                value={form.bio}
                onChange={(event) => setForm((current) => ({ ...current, bio: event.target.value }))}
                placeholder="Add a short description for your profile..."
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveProfile()} disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={profilePreviewOpen} onOpenChange={setProfilePreviewOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-black/95 p-2 sm:max-w-xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Profile photo</DialogTitle>
            <DialogDescription>Expanded profile picture preview.</DialogDescription>
          </DialogHeader>
          {avatarSrc ? (
            <img src={avatarSrc} alt={`@${user.username}`} className="max-h-[82vh] w-full rounded-2xl object-contain" />
          ) : (
            <div className="rounded-2xl border border-white/10 px-4 py-10 text-center text-sm text-white/70">
              No profile photo yet.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
