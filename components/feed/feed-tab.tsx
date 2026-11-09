"use client"

import { useAppShell } from "@/components/providers/app-shell-provider"
import { cn } from "@/lib/utils"
import { ChevronsDown, Film, Grid3X3, PlusSquare } from "lucide-react"
import { useAutoScrollPreference } from "@/hooks/use-auto-scroll-preference"
import { Posts } from "./posts"
import { Reels } from "./reels"
import { AddContent } from "./add-content"

type FeedSubTab = "posts" | "reels" | "add"

const subtabs = [
  { id: "posts" as const, label: "Posts", description: "Photos, text, videos", icon: Grid3X3 },
  { id: "reels" as const, label: "Reels", description: "Full-screen clips", icon: Film },
  { id: "add" as const, label: "Create", description: "Publish and manage", icon: PlusSquare },
]

export function FeedTab() {
  const { feedSubTab, setFeedSubTab } = useAppShell()
  const { enabled: autoScrollEnabled, toggleAutoScroll } = useAutoScrollPreference()
  const showAutoScrollToggle = feedSubTab === "posts" || feedSubTab === "reels"

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="border-b bg-card/95 px-3 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-6xl items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-[1.5rem] border bg-background/70 p-1">
            {subtabs.map((tab) => {
              const Icon = tab.icon
              const active = feedSubTab === tab.id

              return (
                <button
                  key={tab.id}
                  onClick={() => setFeedSubTab(tab.id)}
                  className={cn(
                    "relative flex flex-1 items-center justify-center gap-2 rounded-[1.15rem] px-3 py-2.5 text-sm font-medium transition-all",
                    active
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  <span className="hidden text-xs font-normal text-muted-foreground md:inline">{tab.description}</span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={toggleAutoScroll}
            aria-pressed={autoScrollEnabled}
            aria-label={autoScrollEnabled ? "Turn auto-scroll off" : "Turn auto-scroll on"}
            title={autoScrollEnabled ? "Auto-scroll on" : "Auto-scroll off"}
            className={cn(
              "relative flex h-6 w-6 shrink-0 touch-manipulation items-center justify-center rounded-full border transition-colors",
              autoScrollEnabled
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "border-border bg-muted text-muted-foreground hover:text-foreground",
              !showAutoScrollToggle && "invisible",
            )}
          >
            <ChevronsDown className="h-3 w-3" aria-hidden />
            <span
              aria-hidden
              className={cn(
                "absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full transition-colors",
                autoScrollEnabled ? "bg-emerald-500" : "bg-muted-foreground/40",
              )}
            />
          </button>
        </div>
      </div>

      {feedSubTab === "posts" && <Posts autoScrollEnabled={autoScrollEnabled} />}
      {feedSubTab === "reels" && <Reels autoScrollEnabled={autoScrollEnabled} />}
      {feedSubTab === "add" && <AddContent />}
    </div>
  )
}
