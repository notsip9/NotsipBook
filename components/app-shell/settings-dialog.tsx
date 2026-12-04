"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { BellRing, Download, LifeBuoy, Wallet } from "lucide-react"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { mutateApiResourceCache, setApiResourceCache, useApiResource } from "@/hooks/use-api-resource"
import { apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { useAuth } from "@/components/providers/auth-provider"
import { usePwa } from "@/components/providers/pwa-provider"

type SettingsPayload = {
  settings: {
    id: string
    themePreference: "LIGHT" | "DARK" | "SYSTEM"
    privacySettings: Record<string, unknown>
    notificationPreferences: Record<string, unknown>
  }
}

const DEFAULT_PRIVACY = {
  privateAccount: false,
  showLastSeen: true,
  allowFollowersToMessage: true,
}

const DEFAULT_NOTIFICATIONS = {
  messages: true,
  likes: true,
  comments: true,
  follows: true,
  friendRequests: true,
}

export function SettingsDialog() {
  const { settingsOpen, setSettingsOpen, setWalletOpen } = useAppShell()
  const { user, stats, runtimeConfig, applySession } = useAuth()
  const { installAvailable, installed, promptInstall, secureContext, serviceWorkerReady } = usePwa()
  const { setTheme } = useTheme()
  const { data, loading, refresh: refreshSettings } = useApiResource<SettingsPayload>("/settings/me", {
    enabled: settingsOpen,
  })

  const [themePreference, setThemePreference] = useState<"LIGHT" | "DARK" | "SYSTEM">("SYSTEM")
  const [privacySettings, setPrivacySettings] = useState(DEFAULT_PRIVACY)
  const [notificationPreferences, setNotificationPreferences] = useState(DEFAULT_NOTIFICATIONS)
  const [saving, setSaving] = useState(false)
  const [supportsBadging, setSupportsBadging] = useState(false)
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">(
    "unsupported",
  )

  useEffect(() => {
    if (typeof window === "undefined") {
      return
    }

    setSupportsBadging("setAppBadge" in navigator || "clearAppBadge" in navigator)
    setNotificationPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission)
  }, [])

  useEffect(() => {
    if (!data?.settings) {
      return
    }

    setThemePreference(data.settings.themePreference)
    setPrivacySettings({
      ...DEFAULT_PRIVACY,
      ...(data.settings.privacySettings as Partial<typeof DEFAULT_PRIVACY>),
    })
    setNotificationPreferences({
      ...DEFAULT_NOTIFICATIONS,
      ...(data.settings.notificationPreferences as Partial<typeof DEFAULT_NOTIFICATIONS>),
    })
  }, [data])

  async function handleSave() {
    setSaving(true)
    try {
      const payload = await apiFetch<{ user: NonNullable<typeof user> }>("/settings/me", {
        method: "PATCH",
        body: {
          themePreference,
          privacySettings,
          notificationPreferences,
        },
      })
      setTheme(themePreference.toLowerCase())
      applySession({
        user: payload.user,
        stats: stats ?? null,
        runtimeConfig,
      })
      setApiResourceCache("/settings/me", {
        settings: {
          id: payload.user.id,
          themePreference: payload.user.themePreference,
          privacySettings: payload.user.privacySettings,
          notificationPreferences: payload.user.notificationPreferences,
        },
      })
      setApiResourceCache("/users/me", {
        user: payload.user,
        stats: stats ?? null,
      })
      mutateApiResourceCache(`/users/${payload.user.id}`, (current: { user: typeof payload.user; stats?: unknown; relationship?: unknown } | null) =>
        current
          ? {
              ...current,
              user: payload.user,
            }
          : current,
      )
      await refreshSettings()
      setSettingsOpen(false)
      toast.success("Settings updated.")
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to update settings."))
    } finally {
      setSaving(false)
    }
  }

  async function requestNotificationPermission() {
    if (typeof Notification === "undefined") {
      toast("Browser notifications are not supported on this device.")
      return
    }

    const permission = await Notification.requestPermission()
    setNotificationPermission(permission)
    if (permission === "granted") {
      toast.success("Notifications enabled.")
      return
    }

    toast(permission === "denied" ? "Notifications were blocked for this app." : "Notification permission was dismissed.")
  }

  async function handleInstallApp() {
    if (!secureContext) {
      toast("Open NotsipBook on its trusted HTTPS LAN URL to install it.")
      return
    }

    if (installed) {
      toast.success("NotsipBook is already installed on this device.")
      return
    }

    const outcome = await promptInstall()
    if (outcome === "accepted") {
      toast.success("NotsipBook will be added to this device.")
      return
    }

    if (outcome === "dismissed") {
      toast("App installation was dismissed.")
      return
    }

    toast("Install this app from your browser menu if your current browser does not expose the web install prompt.")
  }

  return (
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Theme, privacy, and notification preferences for this account.</DialogDescription>
        </DialogHeader>

        {loading && !data ? (
          <div className="text-sm text-muted-foreground">Loading settings...</div>
        ) : (
          <div className="space-y-6">
            <section className="space-y-3">
              <div>
                <div className="font-medium">Theme</div>
                <div className="text-sm text-muted-foreground">Choose how NotsipBook looks on this device.</div>
              </div>
              <div className="flex gap-2">
                {(["LIGHT", "DARK", "SYSTEM"] as const).map((option) => (
                  <Button
                    key={option}
                    variant={themePreference === option ? "default" : "outline"}
                    className="flex-1"
                    onClick={() => setThemePreference(option)}
                  >
                    {option[0]}{option.slice(1).toLowerCase()}
                  </Button>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <div className="font-medium">Privacy</div>
                <div className="text-sm text-muted-foreground">Control visibility and who can reach you.</div>
              </div>
              <div className="space-y-3 rounded-2xl border p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">Private account</div>
                    <div className="text-xs text-muted-foreground">Limit profile and feed visibility.</div>
                  </div>
                  <Switch
                    checked={privacySettings.privateAccount}
                    onCheckedChange={(checked) => setPrivacySettings((current) => ({ ...current, privateAccount: checked }))}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">Show last seen</div>
                    <div className="text-xs text-muted-foreground">Let friends and followers see your activity recency.</div>
                  </div>
                  <Switch
                    checked={privacySettings.showLastSeen}
                    onCheckedChange={(checked) => setPrivacySettings((current) => ({ ...current, showLastSeen: checked }))}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">Allow followers to message</div>
                    <div className="text-xs text-muted-foreground">Followers can reach you without being friends.</div>
                  </div>
                  <Switch
                    checked={privacySettings.allowFollowersToMessage}
                    onCheckedChange={(checked) =>
                      setPrivacySettings((current) => ({ ...current, allowFollowersToMessage: checked }))
                    }
                  />
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <div className="font-medium">Notifications</div>
                <div className="text-sm text-muted-foreground">Choose which activities reach you in real time.</div>
              </div>
              <div className="space-y-3 rounded-2xl border p-4">
                {[
                  ["messages", "Messages"],
                  ["likes", "Likes"],
                  ["comments", "Comments"],
                  ["follows", "Followers"],
                  ["friendRequests", "Friend requests"],
                ].map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between">
                    <div className="text-sm font-medium">{label}</div>
                    <Switch
                      checked={Boolean(notificationPreferences[key as keyof typeof DEFAULT_NOTIFICATIONS])}
                      onCheckedChange={(checked) =>
                        setNotificationPreferences((current) => ({ ...current, [key]: checked }))
                      }
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <div className="font-medium">Wallet</div>
                <div className="text-sm text-muted-foreground">Open the protected NotsipBooks wallet from your profile settings.</div>
              </div>
              <div className="rounded-2xl border p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-medium">Open wallet</div>
                    <div className="text-xs text-muted-foreground">
                      Enter your 6-digit wallet PIN before you view balances and transfer history.
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="gap-2"
                    onClick={() => {
                      setSettingsOpen(false)
                      setWalletOpen(true)
                    }}
                  >
                    <Wallet className="h-4 w-4" />
                    Wallet
                  </Button>
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <div className="font-medium">Device integration</div>
                <div className="text-sm text-muted-foreground">Install the app and enable permissions for home-screen badges and alerts.</div>
              </div>
              <div className="space-y-3 rounded-2xl border p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-medium">Install NotsipBook</div>
                    <div className="text-xs text-muted-foreground">
                      {!secureContext
                        ? "Open the HTTPS QA runtime first. Installability and secure media features are disabled on plain HTTP."
                        : installed
                          ? "NotsipBook is already installed on this device."
                          : installAvailable
                            ? "This browser is ready to show the install prompt."
                            : "Use your browser menu if it does not expose the install prompt API."}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="gap-2"
                    onClick={() => void handleInstallApp()}
                    disabled={installed || !secureContext}
                  >
                    <Download className="h-4 w-4" />
                    {installed ? "Installed" : "Install"}
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-medium">Browser notifications</div>
                    <div className="text-xs text-muted-foreground">
                      Current permission: {notificationPermission === "unsupported" ? "Not supported" : notificationPermission}
                    </div>
                  </div>
                  <Button variant="outline" className="gap-2" onClick={() => void requestNotificationPermission()}>
                    <BellRing className="h-4 w-4" />
                    Allow
                  </Button>
                </div>
                <div className="rounded-2xl bg-muted/60 px-3 py-3 text-xs text-muted-foreground">
                  Home-screen badges are active on supported browsers when the app is installed. This device{" "}
                  {supportsBadging ? "supports" : "does not expose"} the web badge API. Service worker registration is{" "}
                  {serviceWorkerReady ? "ready" : "not active yet"}.
                </div>
              </div>
            </section>

            <section className="flex items-center justify-between gap-3 rounded-2xl border p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-medium"><LifeBuoy className="h-4 w-4" /> Help & support</div>
                <div className="text-xs text-muted-foreground">Send a request and track replies from the NotsipBook team.</div>
              </div>
              <Button asChild variant="outline" className="shrink-0"><Link href="/support" onClick={() => setSettingsOpen(false)}>Open support</Link></Button>
            </section>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSettingsOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void handleSave()} disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
