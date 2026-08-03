"use client"

import { useMemo } from "react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Phone, Video, PhoneIncoming, PhoneOutgoing, PhoneMissed, Plus } from "lucide-react"
import { cn } from "@/lib/utils"
import { apiFetch } from "@/lib/api/client"
import { useApiResource } from "@/hooks/use-api-resource"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useAuth } from "@/components/providers/auth-provider"
import { useRealtime } from "@/components/providers/realtime-provider"
import { openPromptDialog } from "@/components/providers/interaction-provider"
import { usePlatformRuntime } from "@/components/providers/platform-runtime-provider"

interface CallRecord {
  id: string
  chatId: string | null
  callType: "VOICE" | "VIDEO"
  status: "MISSED" | "COMPLETED" | "REJECTED" | "CANCELLED" | "ONGOING"
  startedAt: string
  endedAt: string | null
  caller: { id: string; username: string; profilePictureUrl: string | null }
  receiver: { id: string; username: string; profilePictureUrl: string | null } | null
}

function CallIcon({ status }: { status: CallRecord["status"] }) {
  const iconClass = "h-4 w-4"

  if (status === "MISSED") {
    return <PhoneMissed className={cn(iconClass, "text-destructive")} />
  }

  if (status === "COMPLETED") {
    return <PhoneIncoming className={cn(iconClass, "text-primary")} />
  }

  return <PhoneOutgoing className={cn(iconClass, "text-primary")} />
}

export function Calls() {
  const { user } = useAuth()
  const { openChat, openUserPreview } = useAppShell()
  const { startCall: beginRealtimeCall } = useRealtime()
  const { isFeatureEnabled } = usePlatformRuntime()
  const voiceCallsEnabled = isFeatureEnabled("calls.voice")
  const videoCallsEnabled = isFeatureEnabled("calls.video")
  const { data, refresh } = useApiResource<{ items: CallRecord[] }>("/calls/history")
  const calls = useMemo(() => data?.items ?? [], [data?.items])
  const missedCountsByUser = useMemo(() => {
    const counts = new Map<string, number>()

    for (const call of calls) {
      if (call.status !== "MISSED" || call.receiver?.id !== user?.id) {
        continue
      }

      const personId = call.caller.id === user?.id ? call.receiver?.id : call.caller.id
      if (!personId) {
        continue
      }

      counts.set(personId, (counts.get(personId) ?? 0) + 1)
    }

    return counts
  }, [calls, user?.id])

  async function beginCall(receiverId: string, callType: "VOICE" | "VIDEO", chatId?: string | null) {
    if (callType === "VOICE" ? !voiceCallsEnabled : !videoCallsEnabled) {
      toast.error(`${callType === "VIDEO" ? "Video" : "Voice"} calls are temporarily unavailable.`)
      return
    }

    const receiver =
      calls.find((call) => (call.caller.id === user?.id ? call.receiver?.id : call.caller.id) === receiverId)?.caller.id === user?.id
        ? calls.find((call) => call.receiver?.id === receiverId)?.receiver
        : calls.find((call) => call.caller.id === receiverId)?.caller

    await beginRealtimeCall({
      receiverId,
      receiverUsername: receiver?.username ?? "friend",
      chatId,
      callType,
    })
    toast.success(callType === "VIDEO" ? "Video call started." : "Voice call started.")
    refresh()
  }

  async function handleCreateCall() {
    const friends = await apiFetch<{ items: Array<{ id: string; username: string }> }>("/friends/list")
    if (friends.items.length === 0) {
      toast("Add friends first to start a call.")
      return
    }

    const selected = await openPromptDialog({
      title: "Start a new call",
      description: `Type a friend username.\n\nAvailable: ${friends.items.map((friend) => `@${friend.username}`).join(", ")}`,
      defaultValue: friends.items[0]?.username,
      placeholder: "Friend username",
      confirmLabel: "Call",
    })
    if (!selected) {
      return
    }

    const friend = friends.items.find(
      (entry) => entry.username.toLowerCase() === selected.trim().toLowerCase(),
    )
    if (!friend) {
      toast.error("Choose an existing friend username.")
      return
    }

    await beginCall(friend.id, "VOICE")
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="border-b p-4">
        <Button variant="outline" className="w-full justify-start gap-3" onClick={() => void handleCreateCall()} disabled={!voiceCallsEnabled}>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Plus className="h-5 w-5 text-primary" />
          </div>
          <span>Start a new call</span>
        </Button>
      </div>

      <h3 className="px-4 py-2 text-sm font-medium text-muted-foreground">Recent</h3>

      {calls.map((call) => {
        const person = call.caller.id === user?.id ? call.receiver : call.caller
        if (!person) {
          return null
        }
        const missedCount = call.status === "MISSED" && call.receiver?.id === user?.id ? missedCountsByUser.get(person.id) ?? 0 : 0

        return (
          <div key={call.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
            <button
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              onClick={() => {
                if (call.chatId) {
                  openChat({ chatId: call.chatId })
                  return
                }
                openUserPreview(person.id)
              }}
            >
              <Avatar className="h-12 w-12">
                <AvatarImage src={person.profilePictureUrl ?? undefined} />
                <AvatarFallback>{person.username.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>

              <div className="flex min-w-0 flex-1 flex-col items-start">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={cn("truncate font-medium", call.status === "MISSED" && "text-destructive")}>
                    @{person.username}
                  </span>
                  {missedCount > 0 && (
                    <Badge
                      variant="destructive"
                      aria-label={missedCount === 1 ? "1 missed call" : `${missedCount} missed calls`}
                      className="rounded-full px-2 py-0 text-[10px] font-semibold"
                    >
                      {missedCount > 99 ? "99+" : missedCount}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <CallIcon status={call.status} />
                  <span className="truncate">
                    {call.status === "MISSED" ? "Missed call · " : ""}
                    {new Date(call.startedAt).toLocaleString()}
                  </span>
                </div>
              </div>
            </button>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => void beginCall(person.id, "VOICE", call.chatId)} disabled={!voiceCallsEnabled}>
                <Phone className="h-5 w-5 text-primary" />
              </Button>
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => void beginCall(person.id, "VIDEO", call.chatId)} disabled={!videoCallsEnabled}>
                <Video className="h-5 w-5 text-primary" />
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
