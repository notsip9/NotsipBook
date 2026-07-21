"use client"

import { Suspense } from "react"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useAuth } from "@/components/providers/auth-provider"
import { ChatRoom } from "@/components/chats/chat-room"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { ChatsTab } from "@/components/chats/chats-tab"
import { FeedTab } from "@/components/feed/feed-tab"
import { ProfileTab } from "@/components/profile/profile-tab"
import { SettingsDialog } from "@/components/app-shell/settings-dialog"
import { NotificationsDialog } from "@/components/app-shell/notifications-dialog"
import { UserPreviewDialog } from "@/components/app-shell/user-preview-dialog"
import { WalletDialog } from "@/components/app-shell/wallet-dialog"
import { InstallBanner } from "@/components/pwa/install-banner"
import { AuthPage } from "@/components/auth/auth-page"
import { Spinner } from "@/components/ui/spinner"

export default function NotsipBook() {
  const { authenticated, sessionResolved } = useAuth()
  const { activeTab, activeChatId } = useAppShell()

  if (!sessionResolved && !authenticated) {
    return (
      <div className="flex h-[100dvh] min-h-[100dvh] items-center justify-center bg-background">
        <Spinner className="h-6 w-6" />
        <span className="sr-only">Loading NotsipBook</span>
      </div>
    )
  }

  if (!authenticated) {
    return (
      <Suspense fallback={null}>
        <AuthPage mode="login" />
      </Suspense>
    )
  }

  if (activeChatId) {
    return (
      <>
        <ChatRoom chatId={activeChatId} />
        <SettingsDialog />
        <WalletDialog />
        <NotificationsDialog />
        <UserPreviewDialog />
      </>
    )
  }

  return (
    <>
      <div className="flex h-[100dvh] min-h-[100dvh] flex-col overflow-hidden bg-background">
        <Header />
        <InstallBanner />

        <main className="flex flex-1 flex-col overflow-hidden pb-16">
          {activeTab === "chats" && <ChatsTab />}
          {activeTab === "feed" && <FeedTab />}
          {activeTab === "profile" && <ProfileTab />}
        </main>

        <BottomNav />
      </div>
      <SettingsDialog />
      <WalletDialog />
      <NotificationsDialog />
      <UserPreviewDialog />
    </>
  )
}
