"use client"

import { BookOpen } from "lucide-react"
import { Button } from "@/components/ui/button"

const pistonUrl = process.env.NEXT_PUBLIC_PISTON_URL || ""

export function WorkspaceSwitcher() {
  if (!pistonUrl) {
    return null
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        window.location.href = `${pistonUrl}/search`
      }}
      title="Open Search Workspace"
      className="gap-2"
    >
      <BookOpen className="h-4 w-4" />
      <span className="hidden sm:inline">Search</span>
    </Button>
  )
}
