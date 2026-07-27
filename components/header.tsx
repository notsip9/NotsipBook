"use client"

import { useDeferredValue, useEffect, useState } from "react"
import {
  Search,
  Menu,
  Bell,
  Moon,
  Sun,
  Megaphone,
  Star,
  Settings,
  Plus,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useTheme } from "next-themes"
import { apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { useAuth } from "@/components/providers/auth-provider"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useActivity } from "@/components/providers/activity-provider"
import { createStandaloneGroupFlow } from "@/lib/chats/create-standalone-group"
import { WorkspaceSwitcher } from "@/components/workspace-switcher"

type SearchResultState = {
  users: Array<{ id: string; username: string; profilePictureUrl: string | null }>
  communities: Array<{
    id: string
    name: string
    description: string | null
    coverImage: string | null
    joined: boolean
    memberCount: number
  }>
  posts: Array<{ id: string; caption: string; username: string; userId: string; mediaUrl?: string | null }>
  messages: Array<{ id: string; chatId: string; content: string | null; username: string }>
}

export function Header() {
  const { user } = useAuth()
  const { resolvedTheme, setTheme } = useTheme()
  const { counts } = useActivity()
  const {
    openChat,
    focusPost,
    focusCommunity,
    openUserPreview,
    setSettingsOpen,
    setNotificationsOpen,
    setActiveTab,
    setFeedSubTab,
  } = useAppShell()
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<SearchResultState>({ users: [], communities: [], posts: [], messages: [] })
  const deferredQuery = useDeferredValue(query)

  useEffect(() => {
    if (!searchOpen || deferredQuery.trim().length < 2) {
      return
    }

    let cancelled = false

    Promise.all([
      apiFetch<{ items: Array<{ id: string; username: string; profilePictureUrl: string | null }> }>(
        `/search/users?q=${encodeURIComponent(deferredQuery)}`,
      ),
      apiFetch<{
        items: Array<{
          id: string
          name: string
          description: string | null
          coverImage: string | null
          joined: boolean
          memberCount: number
        }>
      }>(`/search/communities?q=${encodeURIComponent(deferredQuery)}`),
      apiFetch<{ items: Array<{ id: string; caption: string; username: string; userId: string; mediaUrl?: string | null }> }>(
        `/search/posts?q=${encodeURIComponent(deferredQuery)}`,
      ),
      apiFetch<{ items: Array<{ id: string; chatId: string; content: string | null; username: string }> }>(
        `/search/messages?q=${encodeURIComponent(deferredQuery)}`,
      ),
    ])
      .then(([users, communities, posts, messages]) => {
        if (!cancelled) {
          setResults({
            users: users.items.slice(0, 4),
            communities: communities.items.slice(0, 4),
            posts: posts.items.slice(0, 4),
            messages: messages.items.slice(0, 4),
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResults({ users: [], communities: [], posts: [], messages: [] })
        }
      })

    return () => {
      cancelled = true
    }
  }, [deferredQuery, searchOpen])

  async function handleCreateGroup() {
    try {
      const payload = await createStandaloneGroupFlow()
      if (!payload?.chatId) {
        return
      }

      openChat({ chatId: payload.chatId })
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to create that group."))
    }
  }

  return (
    <>
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between border-b bg-card px-4">
        <h1 className="text-lg font-bold text-primary">NotsipBook</h1>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="relative h-9 w-9" onClick={() => setNotificationsOpen(true)}>
            <Bell className="h-5 w-5" />
            {counts.notifications > 0 && (
              <span className="absolute right-1 top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                {counts.notifications > 99 ? "99+" : counts.notifications}
              </span>
            )}
            <span className="sr-only">Notifications</span>
          </Button>

          <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => setSearchOpen(true)}>
            <Search className="h-5 w-5" />
            <span className="sr-only">Search</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9">
                <Menu className="h-5 w-5" />
                <span className="sr-only">Menu</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => void handleCreateGroup()}>
                <Plus className="mr-2 h-4 w-4" />
                New group
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setActiveTab("feed")
                  setFeedSubTab("add")
                  toast("Use the Add tab to publish a broadcast-style post or reel.")
                }}
              >
                <Megaphone className="mr-2 h-4 w-4" />
                New broadcast
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => toast("Starred messages are available inside each chat's message actions.")}>
                <Star className="mr-2 h-4 w-4" />
                Starred messages
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <WorkspaceSwitcher />

          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            {resolvedTheme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            <span className="sr-only">Toggle theme</span>
          </Button>

          <Avatar className="h-8 w-8">
            <AvatarImage src={user?.profilePictureUrl ?? undefined} />
            <AvatarFallback>{user?.username.slice(0, 2).toUpperCase() ?? "NB"}</AvatarFallback>
          </Avatar>
        </div>
      </header>

      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Search</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              placeholder="Search people, communities, posts, or messages..."
              className="w-full"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {deferredQuery.trim().length < 2 ? (
              <div className="text-sm text-muted-foreground">
                Type at least two characters to search users, communities, posts, and messages.
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Users</p>
                  <div className="space-y-1">
                    {results.users.map((result) => (
                      <button
                        key={result.id}
                        className="flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left hover:bg-muted/50"
                        onClick={() => {
                          openUserPreview(result.id)
                          setSearchOpen(false)
                        }}
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={result.profilePictureUrl ?? undefined} />
                          <AvatarFallback>{result.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <span>@{result.username}</span>
                      </button>
                    ))}
                    {results.users.length === 0 && <div className="text-muted-foreground">No users found.</div>}
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Communities</p>
                  <div className="space-y-1">
                    {results.communities.map((result) => (
                      <button
                        key={result.id}
                        className="flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left hover:bg-muted/50"
                        onClick={() => {
                          focusCommunity(result.id)
                          setSearchOpen(false)
                        }}
                      >
                        <Avatar className="h-8 w-8 rounded-lg">
                          <AvatarImage src={result.coverImage ?? undefined} />
                          <AvatarFallback className="rounded-lg">{result.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{result.name}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {result.description || `${result.memberCount.toLocaleString()} members`}
                          </div>
                        </div>
                        {result.joined && (
                          <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
                            Admin
                          </span>
                        )}
                      </button>
                    ))}
                    {results.communities.length === 0 && <div className="text-muted-foreground">No communities found.</div>}
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Posts</p>
                  <div className="space-y-1">
                    {results.posts.map((result) => (
                      <button
                        key={result.id}
                        className="flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left hover:bg-muted/50"
                        onClick={() => {
                          focusPost(result.id)
                          setSearchOpen(false)
                        }}
                      >
                        {result.mediaUrl && (
                          <img
                            src={result.mediaUrl}
                            alt=""
                            className="h-8 w-8 rounded object-cover"
                          />
                        )}
                        <span className="truncate">
                          <span className="font-medium">@{result.username}</span> {result.caption}
                        </span>
                      </button>
                    ))}
                    {results.posts.length === 0 && <div className="text-muted-foreground">No posts found.</div>}
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Messages</p>
                  <div className="space-y-1">
                    {results.messages.map((result) => (
                      <button
                        key={result.id}
                        className="w-full rounded-md border px-3 py-2 text-left hover:bg-muted/50"
                        onClick={() => {
                          openChat({ chatId: result.chatId, messageId: result.id })
                          setSearchOpen(false)
                        }}
                      >
                        <span className="font-medium">@{result.username}</span> {result.content}
                      </button>
                    ))}
                    {results.messages.length === 0 && <div className="text-muted-foreground">No messages found.</div>}
                  </div>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
