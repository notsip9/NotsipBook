"use client"

import { useAppShell } from "@/components/providers/app-shell-provider"
import { useActivity } from "@/components/providers/activity-provider"
import { cn } from "@/lib/utils"
import { ChatList } from "./chat-list"
import { Updates } from "./updates"
import { Communities } from "./communities"
import { Calls } from "./calls"

const subtabs = [
  { id: "chats" as const, label: "Chats" },
  { id: "updates" as const, label: "Updates" },
  { id: "communities" as const, label: "Communities" },
  { id: "calls" as const, label: "Calls" },
]

export function ChatsTab() {
  const { chatsSubTab, setChatsSubTab } = useAppShell()
  const { counts } = useActivity()
  const badgeMap = {
    chats: counts.chats,
    updates: counts.updates,
    communities: counts.communities,
    calls: counts.calls,
  } as const

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Subtabs */}
      <div className="flex border-b bg-card">
        {subtabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setChatsSubTab(tab.id)}
            className={cn(
              "flex-1 py-3 text-sm font-medium transition-colors relative",
              chatsSubTab === tab.id
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
            {badgeMap[tab.id] > 0 && (
              <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                {badgeMap[tab.id] > 99 ? "99+" : badgeMap[tab.id]}
              </span>
            )}
            {chatsSubTab === tab.id && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      {chatsSubTab === "chats" && <ChatList />}
      {chatsSubTab === "updates" && <Updates />}
      {chatsSubTab === "communities" && <Communities />}
      {chatsSubTab === "calls" && <Calls />}
    </div>
  )
}
