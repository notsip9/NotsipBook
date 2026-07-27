"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { BellOff, Check, CheckCheck, MessageCircleMore, MoreHorizontal, Pin, Trash2, UserMinus, UserRoundPlus } from "lucide-react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { openConfirmDialog } from "@/components/providers/interaction-provider"
import { useAuth } from "@/components/providers/auth-provider"
import { useRealtime } from "@/components/providers/realtime-provider"
import { apiFetch } from "@/lib/api/client"
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing"
import { formatChatTimestamp, type ChatMessage } from "./chat-room-types"
import { readAllChatConversationSnapshots } from "./chat-local-store"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

interface ChatSummary {
  id: string
  type: "PRIVATE" | "GROUP" | "COMMUNITY"
  name: string
  unreadCount: number
  pinned: boolean
  muted: boolean
  lastActivityAt: string | null
  preview: {
    text: string
    senderLabel: string | null
  }
  lastMessage: {
    id: string
    type: "TEXT" | "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT" | "SYSTEM"
    content: string | null
    metadata: Record<string, unknown>
    senderId: string
    sender: {
      username: string
    }
    createdAt: string
    isDeleted: boolean
    readsCount: number
    deliveryStatus: "sent" | "delivered" | "read" | null
  } | null
  members: Array<{
    userId: string
    role: "ADMIN" | "MEMBER"
    user: {
      username: string
      profilePictureUrl: string | null
      isOnline: boolean
    }
  }>
}

type DeliveryStatus = "sent" | "delivered" | "read" | null

function sortChats(items: ChatSummary[]) {
  return [...items].sort((left, right) => {
    if (left.pinned !== right.pinned) {
      return left.pinned ? -1 : 1
    }

    if (left.pinned && right.pinned) {
      return +new Date(right.lastActivityAt ?? 0) - +new Date(left.lastActivityAt ?? 0)
    }

    return +new Date(right.lastActivityAt ?? 0) - +new Date(left.lastActivityAt ?? 0)
  })
}

function buildSnapshotPreviewFromMessage(message: ChatMessage, chatType: ChatSummary["type"]) {
  const metadata = message.metadata ?? {}
  const displayType = typeof metadata.displayType === "string" ? metadata.displayType : null
  let text: string

  if (message.isDeleted) {
    text = "Message deleted"
  } else if (displayType === "wallet_transfer") {
    text = "Money transfer"
  } else if (displayType === "call") {
    text = typeof message.content === "string" ? message.content : "Call"
  } else if (displayType === "poll") {
    text = message.content ?? "Poll"
  } else if (displayType === "status_reply") {
    text = "Replied to your status"
  } else if (message.type === "IMAGE") {
    text = "Photo"
  } else if (message.type === "VIDEO") {
    text = "Video"
  } else if (message.type === "AUDIO") {
    text = "Voice message"
  } else if (message.type === "DOCUMENT") {
    text = typeof metadata.filename === "string" ? metadata.filename : "Document"
  } else {
    text = (message.content ?? "Message").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim().slice(0, 32) || "Message"
  }

  return {
    text,
    senderLabel: chatType !== "PRIVATE" ? message.sender.username : null,
  }
}

function buildChatSummaryFromSnapshot(snapshot: ReturnType<typeof readAllChatConversationSnapshots>[number], currentUserId: string | undefined): ChatSummary | null {
  const chat = snapshot.chat
  if (!chat) {
    return null
  }

  const lastMessage = snapshot.messages[snapshot.messages.length - 1] ?? null
  const preview = lastMessage
    ? buildSnapshotPreviewFromMessage(lastMessage, chat.type)
    : chat.preview ?? {
        text: "No messages yet",
        senderLabel: null,
      }

  return {
    id: chat.id,
    type: chat.type,
    name: chat.name,
    unreadCount: chat.unreadCount,
    pinned: chat.pinned,
    muted: chat.muted,
    lastActivityAt: lastMessage?.createdAt ?? chat.lastActivityAt,
    preview,
    lastMessage: lastMessage
      ? {
          id: lastMessage.id,
          type: lastMessage.type,
          content: lastMessage.content,
          metadata: lastMessage.metadata,
          senderId: lastMessage.senderId,
          sender: {
            username: lastMessage.sender.username,
          },
          createdAt: lastMessage.createdAt,
          isDeleted: lastMessage.isDeleted,
          readsCount: lastMessage.readsCount,
          deliveryStatus: lastMessage.senderId === currentUserId ? lastMessage.deliveryStatus : null,
        }
      : null,
    members: chat.members.map((member) => ({
      userId: member.userId,
      role: member.role,
      user: {
        username: member.user.username,
        profilePictureUrl: member.user.profilePictureUrl,
        isOnline: member.user.isOnline,
      },
    })),
  }
}

export function ChatList() {
  const { activeChatId, openChat, closeChat, setActiveTab, setProfileSubTab, setFriendsSubTab } = useAppShell()
  const { user } = useAuth()
  const { socket } = useRealtime()
  const { data, error, loading, refresh, hasCachedData } = useApiResource<{ items: ChatSummary[] }>("/chats")
  const chats = data?.items ?? []
  const snapshotChats = useMemo(
    () =>
      sortChats(
        readAllChatConversationSnapshots()
          .map((snapshot) => buildChatSummaryFromSnapshot(snapshot, user?.id))
          .filter((chat): chat is ChatSummary => Boolean(chat)),
      ),
    [user?.id],
  )
  const visibleChats = chats.length > 0 ? chats : snapshotChats
  const [typingByChat, setTypingByChat] = useState<Record<string, string>>({})
  const [actionsChat, setActionsChat] = useState<ChatSummary | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<{ name: string; profilePictureUrl: string | null } | null>(null)
  const typingTimeoutsRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const actionsViewerMembership = actionsChat?.members.find((member) => member.userId === user?.id) ?? null
  const actionsViewerIsAdmin = actionsViewerMembership?.role === "ADMIN"

  useEffect(() => {
    if (activeChatId) {
      return
    }

    void refresh()

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        void refresh()
      }
    }

    window.addEventListener("focus", handleFocus)
    document.addEventListener("visibilitychange", handleFocus)

    return () => {
      window.removeEventListener("focus", handleFocus)
      document.removeEventListener("visibilitychange", handleFocus)
    }
  }, [activeChatId, refresh])

  function renderDeliveryStatusIcon(status: DeliveryStatus) {
    if (!status) {
      return null
    }

    if (status === "read") {
      return <CheckCheck className="h-4 w-4 text-sky-500" />
    }

    if (status === "delivered") {
      return <CheckCheck className="h-4 w-4 text-muted-foreground" />
    }

    return <Check className="h-4 w-4 text-muted-foreground" />
  }

  async function togglePin(chat: ChatSummary) {
    await apiFetch(`/chats/${chat.id}/${chat.pinned ? "unpin" : "pin"}`, {
      method: "POST",
    })
      refresh()
  }

  async function toggleMute(chat: ChatSummary) {
    await apiFetch(`/chats/${chat.id}/${chat.muted ? "unmute" : "mute"}`, {
      method: "POST",
    })
    toast(chat.muted ? "Chat unmuted." : "Chat muted.")
    refresh()
  }

  async function handleClearChat(chat: ChatSummary) {
    setActionsChat(null)

    if (
      !(await openConfirmDialog({
        title: "Clear this chat?",
        description: "This removes the current messages from your view only, but keeps the chat in your list.",
        confirmLabel: "Clear chat",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return
    }

    try {
      await apiFetch(`/chats/${chat.id}/clear`, {
        method: "POST",
      })
      if (activeChatId === chat.id) {
        closeChat()
      }
      toast.success("Chat cleared from your view.")
      await refresh()
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to clear this chat."))
    }
  }

  async function handleDeleteChatLocal(chat: ChatSummary) {
    setActionsChat(null)

    if (
      !(await openConfirmDialog({
        title: "Delete this chat locally?",
        description: "This removes the conversation from your list for now, but it can return when new messages arrive later.",
        confirmLabel: "Delete chat",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return
    }

    try {
      await apiFetch(`/chats/${chat.id}/delete-local`, {
        method: "POST",
      })
      if (activeChatId === chat.id) {
        closeChat()
      }
      toast.success("Chat removed from your view.")
      await refresh()
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this chat."))
    }
  }

  async function handleLeaveGroup(chat: ChatSummary) {
    setActionsChat(null)

    if (
      !(await openConfirmDialog({
        title: "Leave this group?",
        description: "You will stop receiving new messages here unless an admin adds you back.",
        confirmLabel: "Leave group",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return
    }

    try {
      await apiFetch(`/chats/${chat.id}/leave`, {
        method: "POST",
      })
      if (activeChatId === chat.id) {
        closeChat()
      }
      toast.success("You left the group.")
      await refresh()
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to leave this group."))
    }
  }

  async function handleDeleteGroup(chat: ChatSummary) {
    setActionsChat(null)

    if (
      !(await openConfirmDialog({
        title: "Delete this group permanently?",
        description: "This removes the group for every member and cannot be undone.",
        confirmLabel: "Delete group",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return
    }

    try {
      await apiFetch(`/chats/${chat.id}`, {
        method: "DELETE",
      })
      if (activeChatId === chat.id) {
        closeChat()
      }
      toast.success("Group deleted.")
      await refresh()
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this group."))
    }
  }

  useEffect(() => {
    if (!socket) {
      return
    }

    void refresh()

    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleRefresh = () => {
      if (refreshTimer) {
        clearTimeout(refreshTimer)
      }

      refreshTimer = setTimeout(() => {
        void refresh()
      }, 650)
    }

    const handleDisconnect = () => {
      setTypingByChat({})
    }

    socket.on("chat_activity", scheduleRefresh)
    socket.on("chat_deleted", scheduleRefresh)
    socket.on("connect", scheduleRefresh)
    socket.on("disconnect", handleDisconnect)

    const handleTypingStart = (payload: { chatId: string; userId?: string; username: string }) => {
      if (!payload.chatId || !payload.username || payload.userId === user?.id) {
        return
      }

      setTypingByChat((current) => ({
        ...current,
        [payload.chatId]: payload.username,
      }))

      if (typingTimeoutsRef.current[payload.chatId]) {
        clearTimeout(typingTimeoutsRef.current[payload.chatId])
      }

      typingTimeoutsRef.current[payload.chatId] = setTimeout(() => {
        setTypingByChat((current) => {
          const next = { ...current }
          delete next[payload.chatId]
          return next
        })
      }, 5000)
    }

    const handleTypingStop = (payload: { chatId: string }) => {
      if (!payload.chatId) {
        return
      }

      if (typingTimeoutsRef.current[payload.chatId]) {
        clearTimeout(typingTimeoutsRef.current[payload.chatId])
        delete typingTimeoutsRef.current[payload.chatId]
      }

      setTypingByChat((current) => {
        const next = { ...current }
        delete next[payload.chatId]
        return next
      })
    }

    socket.on("typing_start", handleTypingStart)
    socket.on("typing_stop", handleTypingStop)

    return () => {
      if (refreshTimer) {
        clearTimeout(refreshTimer)
      }
      Object.values(typingTimeoutsRef.current).forEach((timeout) => clearTimeout(timeout))
      typingTimeoutsRef.current = {}
      socket.off("chat_activity", scheduleRefresh)
      socket.off("chat_deleted", scheduleRefresh)
      socket.off("connect", scheduleRefresh)
      socket.off("disconnect", handleDisconnect)
      socket.off("typing_start", handleTypingStart)
      socket.off("typing_stop", handleTypingStop)
    }
  }, [refresh, socket, user?.id])

  return (
    <div className="relative flex-1 overflow-y-auto pb-28">
      {loading && visibleChats.length === 0 && !hasCachedData && (
        <div className="flex min-h-full flex-col items-center justify-center px-6 py-12 text-center">
          <div className="text-sm text-muted-foreground">Loading conversations...</div>
        </div>
      )}

      {!loading && error && visibleChats.length === 0 && !hasCachedData && (
        <div className="flex min-h-full flex-col items-center justify-center px-6 py-12 text-center">
          <div className="text-sm font-medium text-foreground">Unable to load conversations</div>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            {error.status === 0
              ? "No saved conversations are available on this device yet. Open your chats while online so they remain available offline."
              : getUserFacingErrorMessage(error, "Conversations are unavailable right now.")}
          </p>
          <Button className="mt-4" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {!loading && !error && visibleChats.length === 0 && (
        <div className="flex min-h-full flex-col items-center justify-center px-6 py-12 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <MessageCircleMore className="h-8 w-8 text-primary" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">No conversations yet</h3>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            Chats on NotsipBook start from friendships. Discover friends first, then open a conversation from their profile.
          </p>
          <Button
            className="mt-4 gap-2"
            onClick={() => {
              setActiveTab("profile")
              setProfileSubTab("friends")
              setFriendsSubTab("discover")
            }}
          >
            <UserRoundPlus className="h-4 w-4" />
            Discover friends
          </Button>
        </div>
      )}

      {visibleChats.map((chat) => {
        const avatarUser = chat.members.find((member) => member.userId !== user?.id)?.user ?? chat.members[0]?.user
        const typingUsername = typingByChat[chat.id]
        const lastMessage = chat.lastMessage
        const lastMessageStatus = lastMessage && lastMessage.senderId === user?.id ? lastMessage.deliveryStatus : null
        return (
          <div
            key={chat.id}
            className={cn(
              "flex items-center gap-3 border-b border-border/60 px-4 py-3 transition-colors hover:bg-muted/50",
              chat.pinned && "bg-primary/[0.03]",
            )}
          >
            <button
              className="rounded-full"
              onClick={() =>
                setAvatarPreview({
                  name: chat.name,
                  profilePictureUrl: avatarUser?.profilePictureUrl ?? null,
                })
              }
            >
              <Avatar className="h-12 w-12 flex-shrink-0">
                <AvatarImage src={avatarUser?.profilePictureUrl ?? undefined} />
                <AvatarFallback>{chat.name.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
            </button>

            <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openChat({ chatId: chat.id })}>

              <div className="flex min-w-0 flex-1 flex-col items-start overflow-hidden">
                <div className="flex w-full items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-foreground">{chat.name}</span>
                    {chat.pinned && <Pin className="h-3.5 w-3.5 text-primary" />}
                    {chat.muted && <BellOff className="h-3.5 w-3.5 text-muted-foreground" />}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-xs",
                      chat.unreadCount > 0 ? "font-medium text-primary" : "text-muted-foreground",
                    )}
                  >
                    {formatChatTimestamp(chat.lastActivityAt)}
                  </span>
                </div>

                <div className="flex w-full items-center gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    {!typingUsername && lastMessageStatus && (
                      <span className="flex-shrink-0 text-muted-foreground">{renderDeliveryStatusIcon(lastMessageStatus)}</span>
                    )}

                    <span
                      className={cn(
                        "truncate text-sm",
                        typingUsername
                          ? "font-medium text-primary"
                          : chat.unreadCount > 0
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                      )}
                    >
                      {typingUsername
                        ? `${typingUsername} is typing...`
                        : chat.preview.senderLabel
                          ? `${chat.preview.senderLabel}: ${chat.preview.text}`
                          : (chat.preview.text || "No messages yet")}
                    </span>
                  </div>

                  {chat.unreadCount > 0 && (
                    <span
                      aria-label={`${chat.unreadCount} unread messages`}
                      className="flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground"
                    >
                      {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void togglePin(chat)}>{chat.pinned ? "Unpin chat" : "Pin chat"}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void toggleMute(chat)}>{chat.muted ? "Unmute chat" : "Mute chat"}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => openChat({ chatId: chat.id })}>Open conversation</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setActionsChat(chat)}>Actions</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      })}

      {!activeChatId && (
        <Button
          type="button"
          size="icon"
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-4 z-20 h-14 w-14 rounded-full shadow-xl"
          onClick={() => {
            setActiveTab("profile")
            setProfileSubTab("friends")
            setFriendsSubTab("list")
          }}
        >
          <UserRoundPlus className="h-5 w-5" />
          <span className="sr-only">Start a new conversation</span>
        </Button>
      )}

      <Dialog
        open={Boolean(actionsChat)}
        onOpenChange={(open) => {
          if (!open) {
            setActionsChat(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Actions</DialogTitle>
            <DialogDescription>
              {actionsChat?.type === "PRIVATE"
                ? "Quick local actions for this conversation."
                : "Quick group actions for this conversation."}
            </DialogDescription>
          </DialogHeader>

          {actionsChat ? (
            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start gap-2" onClick={() => void handleClearChat(actionsChat)}>
                <Trash2 className="h-4 w-4" />
                Clear Chat
              </Button>

              {actionsChat.type === "PRIVATE" ? (
                <Button
                  variant="outline"
                  className="w-full justify-start gap-2 border-destructive/30 text-destructive hover:text-destructive"
                  onClick={() => void handleDeleteChatLocal(actionsChat)}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Chat
                </Button>
              ) : (
                <>
                  <Button variant="outline" className="w-full justify-start gap-2" onClick={() => void handleLeaveGroup(actionsChat)}>
                    <UserMinus className="h-4 w-4" />
                    Leave Group
                  </Button>
                  {actionsViewerIsAdmin ? (
                    <Button
                      variant="outline"
                      className="w-full justify-start gap-2 border-destructive/30 text-destructive hover:text-destructive"
                      onClick={() => void handleDeleteGroup(actionsChat)}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete Group
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(avatarPreview)}
        onOpenChange={(open) => {
          if (!open) {
            setAvatarPreview(null)
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-black/95 p-2 sm:max-w-xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Profile photo</DialogTitle>
            <DialogDescription>Expanded profile picture preview.</DialogDescription>
          </DialogHeader>
          {avatarPreview?.profilePictureUrl ? (
            <img src={avatarPreview.profilePictureUrl} alt={avatarPreview.name} className="max-h-[82vh] w-full rounded-2xl object-contain" />
          ) : (
            <div className="rounded-2xl border border-white/10 px-4 py-10 text-center text-sm text-white/70">
              No profile photo yet.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
