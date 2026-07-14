"use client"

import { AlertCircle, BadgeCheck, Clock3, ShieldAlert, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export type VerificationApplicantType =
  | "CLINICIAN"
  | "STUDENT"
  | "INSTITUTION"
  | "INSTITUTION_STAFF"
  | "HEALTH_WORKER"
  | "OTHER"

export type VerificationStatus =
  | "UNVERIFIED"
  | "PENDING"
  | "NEEDS_MORE_INFO"
  | "APPROVED"
  | "REJECTED"
  | "REVOKED"

const statusConfig = {
  UNVERIFIED: {
    label: "Unverified",
    icon: ShieldAlert,
    className: "border-muted-foreground/25 bg-muted/60 text-muted-foreground",
  },
  PENDING: {
    label: "Under review",
    icon: Clock3,
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  NEEDS_MORE_INFO: {
    label: "Needs info",
    icon: AlertCircle,
    className: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  APPROVED: {
    label: "Verified",
    icon: BadgeCheck,
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  REJECTED: {
    label: "Rejected",
    icon: XCircle,
    className: "border-destructive/30 bg-destructive/10 text-destructive",
  },
  REVOKED: {
    label: "Revoked",
    icon: XCircle,
    className: "border-destructive/30 bg-destructive/10 text-destructive",
  },
} satisfies Record<VerificationStatus, { label: string; icon: typeof BadgeCheck; className: string }>

export function formatApplicantType(value: VerificationApplicantType | null | undefined) {
  switch (value) {
    case "CLINICIAN":
      return "Clinician"
    case "STUDENT":
      return "Student"
    case "INSTITUTION":
      return "Institution"
    case "INSTITUTION_STAFF":
      return "Institution staff"
    case "HEALTH_WORKER":
      return "Health worker"
    case "OTHER":
      return "Healthcare professional"
    default:
      return "Not selected"
  }
}

export function formatVerificationStatus(value: VerificationStatus) {
  return statusConfig[value].label
}

export function VerificationBadge({
  status,
  summary,
  compact = false,
  className,
}: {
  status: VerificationStatus
  summary?: string | null
  compact?: boolean
  className?: string
}) {
  const config = statusConfig[status]
  const Icon = config.icon

  return (
    <Badge
      variant="outline"
      title={summary || config.label}
      className={cn("max-w-full gap-1.5", config.className, className)}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{compact && status === "APPROVED" ? "Verified" : config.label}</span>
    </Badge>
  )
}
