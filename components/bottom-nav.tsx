"use client"

import { MessageCircle, Clapperboard, User } from "lucide-react"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { useActivity } from "@/components/providers/activity-provider"
import { cn } from "@/lib/utils"

export function BottomNav() {
  const { activeTab, setActiveTab } = useAppShell()
  const { counts } = useActivity()
  const tabs = [
    { id: "chats" as const, label: "Chats", icon: MessageCircle, badge: counts.totalChatsTab, dotOnly: true },
    { id: "feed" as const, label: "Feed", icon: Clapperboard, badge: counts.totalFeedTab },
    { id: "profile" as const, label: "Profile", icon: User, badge: counts.profile },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t bg-card">
      <div className="flex h-16 items-center justify-around">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "relative flex flex-col items-center gap-1 px-6 py-2 transition-colors",
                isActive
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.badge > 0 &&
                (tab.dotOnly ? (
                  <span className="absolute right-5 top-2.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-card" />
                ) : (
                  <span className="absolute right-3 top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    {tab.badge > 99 ? "99+" : tab.badge}
                  </span>
                ))}
              <Icon className={cn("h-6 w-6", isActive && "fill-primary/20")} />
              <span className={cn("text-xs font-medium", isActive && "font-semibold")}>
                {tab.label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
