"use client"

import type { RefObject } from "react"
import { BadgeCheck, Building2, UserRound } from "lucide-react"
import { NEXUS_FOCAL_OFFSET, NEXUS_GAP, NEXUS_STATIONS, type NexusStyle } from "@/components/auth/nexus-config"

/** Structural ribs repeated down the corridor. */
const RIBS = Array.from({ length: 15 }, (_, index) => -(180 + index * 300))

const focalZ = (index: number) => -(index * NEXUS_GAP + NEXUS_FOCAL_OFFSET)
const waypointZ = (index: number) => -(index * NEXUS_GAP + NEXUS_FOCAL_OFFSET - 200)

export function NexusScene({
  active,
  worldRef,
}: {
  active: number
  worldRef: RefObject<HTMLDivElement | null>
}) {
  return (
    <div className="nexus-stage" aria-hidden="true">
      <div className="nexus-sky" />
      <div className="nexus-world" ref={worldRef}>
        <div className="nexus-plane nexus-ceil" />
        <div className="nexus-plane nexus-wall nexus-wall-left" />
        <div className="nexus-plane nexus-wall nexus-wall-right" />
        <div className="nexus-plane nexus-floor" />

        {RIBS.map((z) => (
          <div key={z} className="nexus-rib" style={{ transform: `translateZ(${z}px)` }} />
        ))}

        {NEXUS_STATIONS.map((station, index) => (
          <div
            key={`wp-${station.id}`}
            className="nexus-waypoint"
            style={
              {
                transform: `translate3d(0, 356px, ${waypointZ(index)}px) rotateX(90deg)`,
                "--accent": station.accent,
              } as NexusStyle
            }
          >
            <span className="nexus-waypoint-ring" />
            <span className="nexus-waypoint-ring" />
          </div>
        ))}

        {NEXUS_STATIONS.map((station, index) => (
          <div
            key={station.id}
            className="nexus-focal"
            data-station={station.id}
            data-active={active === index}
            style={{ transform: `translateZ(${focalZ(index)}px)` }}
          >
            {index === 0 && <IdentityCore />}
            {index === 1 && <CredentialCard />}
            {index === 2 && <VaultCoin />}
            {index === 3 && <AccessPortal />}
          </div>
        ))}
      </div>
      <div className="nexus-vignette" />
    </div>
  )
}

function IdentityCore() {
  return (
    <div className="nx-core">
      <div className="nx-core-glow" />
      <div className="nx-ring nx-ring-conic" />
      <div className="nx-ring nx-ring-dashed" />
      <div className="nx-ring nx-ring-conic-2" />
      <div className="nx-ring nx-ring-mid" />
      <div className="nx-core-scan">
        <span />
      </div>
      <div className="nx-orbit">
        <i />
        <i />
        <i />
      </div>
      <div className="nx-hex">
        <span>N</span>
      </div>
      <div className="nx-caption">Identity Core Â· One account per person</div>
    </div>
  )
}

function CredentialCard() {
  return (
    <div className="nx-float">
      <div className="nx-idcard">
        <div className="nx-idcard-head">
          <div className="nx-avatar">
            <UserRound className="h-11 w-11" strokeWidth={1.5} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="nx-skel w-44" />
            <div className="nx-skel mt-2.5 w-28" />
          </div>
          <div className="nx-verified">
            <BadgeCheck className="h-4 w-4" /> VERIFIED AS
          </div>
        </div>
        <div className="nx-idrows">
          <div className="nx-idrow">
            <span>Verified as</span>
            <strong>Profession Â· licence Â· role</strong>
          </div>
          <div className="nx-idrow">
            <span>Active at</span>
            <strong>Institution or government body</strong>
          </div>
          <div className="nx-idrow">
            <span>Location</span>
            <strong>Shown on the public profile</strong>
          </div>
        </div>
        <div className="nx-idfoot">
          <span className="nx-chip">CREDENTIAL RECORD</span>
          <span className="nx-barcode" />
        </div>
      </div>
      <div className="nx-pill nx-pill-tr">
        <Building2 className="h-4 w-4" /> ISSUER LINKED
      </div>
      <div className="nx-pill nx-pill-bl">
        <span className="nx-dot" /> LIVE STATUS
      </div>
    </div>
  )
}

function VaultCoin() {
  return (
    <div className="nx-float" style={{ animationDuration: "6.5s" }}>
      <div className="nx-coin">
        <div className="nx-coin-halo" />
        <svg className="nx-coin-text" viewBox="0 0 520 520">
          <defs>
            <path
              id="nx-coin-path"
              d="M 260,260 m -232,0 a 232,232 0 1,1 464,0 a 232,232 0 1,1 -464,0"
            />
          </defs>
          <text className="nx-coin-textpath">
            <textPath href="#nx-coin-path" startOffset="0">
              NOTSIPBOOK â€¢ 1 NB = 1 RWF â€¢ FULLY BACKED â€¢ SEND â€¢ SPEND â€¢ EARN â€¢ NOTSIPBOOK â€¢ 1 NB = 1 RWF â€¢ FULLY BACKED â€¢
            </textPath>
          </text>
        </svg>
        <div className="nx-coin-disc">
          <div className="nx-coin-face">
            <span className="nx-coin-nb">NB</span>
            <span className="nx-coin-sub">notsipbooks</span>
          </div>
        </div>
      </div>
      <div className="nx-pill nx-pill-tr">1 NB = 1 RWF</div>
      <div className="nx-pill nx-pill-bl">FULLY BACKED</div>
    </div>
  )
}

function AccessPortal() {
  return (
    <div className="nx-portal">
      <div className="nx-portal-halo" />
      <div className="nx-portal-outer" />
      <div className="nx-portal-arch">
        <div className="nx-portal-swirl" />
        <div className="nx-portal-lines" />
        <div className="nx-portal-core" />
      </div>
      <div className="nx-portal-base" />
      <div className="nx-caption" style={{ "--accent": "#ffcf6b" } as NexusStyle}>
        Access Terminal
      </div>
    </div>
  )
}
