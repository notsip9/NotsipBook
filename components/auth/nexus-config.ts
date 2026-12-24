import type { CSSProperties } from "react"
import { BadgeCheck, Fingerprint, KeyRound, Wallet, type LucideIcon } from "lucide-react"

export type AuthNexusMode = "login" | "register"

export type NexusStyle = CSSProperties & { [key: `--${string}`]: string | number | undefined }

export type NexusStation = {
  id: "identity" | "credentials" | "vault" | "terminal"
  code: string
  name: string
  short: string
  icon: LucideIcon
  accent: string
  headline: string
  body: string
  facts: string[]
}

/** Distance (px) between station origins along the corridor. */
export const NEXUS_GAP = 760
/** How far (px) in front of the camera the active station hologram floats. */
export const NEXUS_FOCAL_OFFSET = 560

export const NEXUS_STATIONS: NexusStation[] = [
  {
    id: "identity",
    code: "Zone 01",
    name: "Identity Gate",
    short: "Identity",
    icon: Fingerprint,
    accent: "#38e8ff",
    headline: "One identity for people, money, trading, and business.",
    body:
      "NotsipBook is open to every profession and business. Build a profile others can check before they deal with you.",
    facts: [
      "Any profession, any business",
      "One account per person",
      "No faces, no government ID systems, no Google sign-in",
    ],
  },
  {
    id: "credentials",
    code: "Zone 02",
    name: "Credential Hall",
    short: "Credentials",
    icon: BadgeCheck,
    accent: "#a78bfa",
    headline: "Verified as. Active at.",
    body:
      "See what someone is verified as, where they are active, and which institution or government body stands behind it.",
    facts: [
      "Verified as — profession, licence, role",
      "Active at — institution or government body",
      "Public profile shows who stands behind it",
    ],
  },
  {
    id: "vault",
    code: "Zone 03",
    name: "The Vault",
    short: "Vault",
    icon: Wallet,
    accent: "#2ee6a6",
    headline: "Backed notsipbooks.",
    body:
      "notsipbooks is backed e-money pegged 1:1 to the Rwandan franc — send, spend and earn without a floating coin.",
    facts: [
      "1 NB = 1 RWF, fully backed",
      "Send, spend, receive and earn",
      "Auditable ledger, not a floating coin",
    ],
  },
  {
    id: "terminal",
    code: "Zone 04",
    name: "Access Terminal",
    short: "Terminal",
    icon: KeyRound,
    accent: "#ffcf6b",
    headline: "Access terminal.",
    body:
      "Walk into the terminal to sign in or create your NotsipBook account. The walkthrough stays right here behind you.",
    facts: [
      "Use your username or @notsip.book handle",
      "One identity for people, money, trading, business",
      "Wallet, profile and messaging in one place",
    ],
  },
]
