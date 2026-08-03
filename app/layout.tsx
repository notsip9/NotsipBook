import type { Metadata, Viewport } from 'next'
import { AuthProvider } from '@/components/providers/auth-provider'
import { AppShellProvider } from '@/components/providers/app-shell-provider'
import { InteractionProvider } from '@/components/providers/interaction-provider'
import { PwaProvider } from '@/components/providers/pwa-provider'
import { RealtimeProvider } from '@/components/providers/realtime-provider'
import { ActivityProvider } from '@/components/providers/activity-provider'
import { FriendSyncProvider } from '@/components/providers/friend-sync-provider'
import { FeedSyncProvider } from '@/components/providers/feed-sync-provider'
import { OfflineSyncProvider } from '@/components/providers/offline-sync-provider'
import { PlatformRuntimeProvider } from '@/components/providers/platform-runtime-provider'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import './globals.css'

export const metadata: Metadata = {
  title: 'NotsipBook - Connect, Share, Chat',
  description: 'A social platform combining messaging and content sharing',
  generator: 'v0.app',
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "NotsipBook",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0f' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <PwaProvider>
            <InteractionProvider>
              <AuthProvider>
                <PlatformRuntimeProvider>
                  <AppShellProvider>
                    <RealtimeProvider>
                      <FriendSyncProvider>
                        <OfflineSyncProvider>
                          <FeedSyncProvider>
                            <ActivityProvider>
                              {children}
                              <Toaster richColors closeButton visibleToasts={2} duration={2500} position="top-center" />
                            </ActivityProvider>
                          </FeedSyncProvider>
                        </OfflineSyncProvider>
                      </FriendSyncProvider>
                    </RealtimeProvider>
                  </AppShellProvider>
                </PlatformRuntimeProvider>
              </AuthProvider>
            </InteractionProvider>
          </PwaProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
