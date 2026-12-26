"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Moon,
  MoveVertical,
  Pause,
  Play,
  Sun,
  X,
} from "lucide-react"
import { AuthTerminal } from "@/components/auth/auth-form"
import { NexusScene } from "@/components/auth/nexus-scene"
import { NEXUS_GAP, NEXUS_STATIONS, type AuthNexusMode, type NexusStyle } from "@/components/auth/nexus-config"
import { cn } from "@/lib/utils"

const LAST_STATION = NEXUS_STATIONS.length - 1
const MOBILE_QUERY = "(max-width: 1023px)"

function isMobileViewport() {
  return typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches
}

export function AuthNexus({
  mode,
  nextPath,
  initialStation = 0,
  initialLighting = "night",
}: {
  mode: AuthNexusMode
  nextPath?: string
  initialStation?: number
  initialLighting?: "night" | "day"
}) {
  const startStation = Math.max(0, Math.min(LAST_STATION, initialStation))
  const [active, setActive] = useState(startStation)
  const [terminalOpen, setTerminalOpen] = useState(false)
  const [lighting, setLighting] = useState<"night" | "day">(initialLighting)
  const [tour, setTour] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const mapDotRef = useRef<HTMLSpanElement>(null)
  const cameraTargetRef = useRef(startStation)
  const cameraPosRef = useRef(startStation)
  const activeRef = useRef(startStation)
  const pointerTargetRef = useRef({ x: 0, y: 0 })
  const touchStartRef = useRef<{ x: number; y: number; id: number } | null>(null)

  const station = NEXUS_STATIONS[active]
  const terminalLive = active === LAST_STATION

  const goTo = useCallback((index: number, opts?: { fromTour?: boolean }) => {
    const next = Math.max(0, Math.min(LAST_STATION, index))
    cameraTargetRef.current = next
    activeRef.current = next
    setActive(next)
    if (!opts?.fromTour) setTour(false)
    if (next === LAST_STATION && isMobileViewport()) {
      setTerminalOpen(true)
      setTour(false)
    }
  }, [])

  // Smooth camera glide: drives CSS variables on the 3D world.
  useEffect(() => {
    const root = rootRef.current
    const world = worldRef.current
    if (!root) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let frame = 0
    let lookX = 0
    let lookY = 0

    const render = () => {
      const target = cameraTargetRef.current
      const current = cameraPosRef.current
      const factor = reduced ? 1 : 0.085
      const next = Math.abs(target - current) < 0.0015 ? target : current + (target - current) * factor
      cameraPosRef.current = next

      if (world) {
        world.style.setProperty("--cam", `${(next * NEXUS_GAP).toFixed(2)}px`)
        lookX += (pointerTargetRef.current.x - lookX) * 0.08
        lookY += (pointerTargetRef.current.y - lookY) * 0.08
        world.style.setProperty("--look-y", `${(lookX * 3.4).toFixed(3)}deg`)
        world.style.setProperty("--look-x", `${(-lookY * 2.2).toFixed(3)}deg`)
      }

      const progress = next / LAST_STATION
      root.style.setProperty("--walk", progress.toFixed(4))
      if (mapDotRef.current) {
        mapDotRef.current.style.left = `${(10 + progress * 80).toFixed(2)}%`
        mapDotRef.current.style.top = `${(84 - progress * 67).toFixed(2)}%`
      }
      frame = window.requestAnimationFrame(render)
    }

    frame = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(frame)
  }, [])

  // Wheel and swipe navigation.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    let wheelAccumulator = 0
    let lastStepAt = 0

    const handleWheel = (event: WheelEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("[data-nexus-terminal]")) return
      event.preventDefault()
      const now = performance.now()
      const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 120 : 1
      wheelAccumulator += event.deltaY * unit
      if (now - lastStepAt < 720) return
      if (Math.abs(wheelAccumulator) < 48) return
      const direction = wheelAccumulator > 0 ? 1 : -1
      wheelAccumulator = 0
      lastStepAt = now
      const current = cameraTargetRef.current
      const next = current + direction
      if (next >= 0 && next <= LAST_STATION) goTo(next)
    }

    const handleTouchStart = (event: TouchEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("[data-nexus-terminal]")) return
      const touch = event.changedTouches[0]
      if (!touch) return
      touchStartRef.current = { x: touch.clientX, y: touch.clientY, id: touch.identifier }
    }

    const handleTouchEnd = (event: TouchEvent) => {
      const start = touchStartRef.current
      touchStartRef.current = null
      if (!start) return
      const target = event.target as HTMLElement | null
      if (target?.closest("[data-nexus-terminal]")) return
      const touch = Array.from(event.changedTouches).find((item) => item.identifier === start.id)
      if (!touch) return
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      let direction = 0
      if (Math.abs(dy) > 56 && Math.abs(dy) > Math.abs(dx) * 1.1) direction = dy < 0 ? 1 : -1
      else if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.2) direction = dx < 0 ? 1 : -1
      if (!direction) return
      const current = cameraTargetRef.current
      const next = current + direction
      if (next >= 0 && next <= LAST_STATION) goTo(next)
    }

    root.addEventListener("wheel", handleWheel, { passive: false })
    root.addEventListener("touchstart", handleTouchStart, { passive: true })
    root.addEventListener("touchend", handleTouchEnd, { passive: true })
    return () => {
      root.removeEventListener("wheel", handleWheel)
      root.removeEventListener("touchstart", handleTouchStart)
      root.removeEventListener("touchend", handleTouchEnd)
    }
  }, [goTo])

  // Keyboard navigation.
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const key = event.key.toLowerCase()
      if (key === "escape") {
        setTerminalOpen(false)
        return
      }
      if (["arrowright", "arrowdown", "pagedown", "d"].includes(key)) {
        event.preventDefault()
        goTo(cameraTargetRef.current + 1)
      } else if (["arrowleft", "arrowup", "pageup", "a"].includes(key)) {
        event.preventDefault()
        goTo(cameraTargetRef.current - 1)
      } else if (key === "home") {
        goTo(0)
      } else if (key === "end") {
        goTo(LAST_STATION)
      }
    }
    window.addEventListener("keydown", handleKey)
    return () => window.removeEventListener("keydown", handleKey)
  }, [goTo])

  // Guided auto-tour.
  useEffect(() => {
    if (!tour) return
    if (activeRef.current >= LAST_STATION) {
      setTour(false)
      return
    }
    const timer = window.setTimeout(() => {
      goTo(activeRef.current + 1, { fromTour: true })
    }, 5200)
    return () => window.clearTimeout(timer)
  }, [tour, active, goTo])

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return
    pointerTargetRef.current = {
      x: (event.clientX / window.innerWidth) * 2 - 1,
      y: (event.clientY / window.innerHeight) * 2 - 1,
    }
  }

  function handlePointerLeave() {
    pointerTargetRef.current = { x: 0, y: 0 }
  }

  return (
    <div
      ref={rootRef}
      className="nexus-root"
      data-lighting={lighting}
      data-terminal-open={terminalOpen ? "true" : "false"}
      style={{ "--accent": station.accent } as NexusStyle}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <NexusScene active={active} worldRef={worldRef} />

      {/* Top HUD */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-3 sm:p-5 lg:p-6">
        <div className="nexus-glass pointer-events-auto flex items-center gap-3 rounded-2xl px-3 py-2.5 sm:px-4">
          <span className="nexus-mark">N</span>
          <div className="leading-none">
            <div className="text-[15px] font-semibold tracking-tight text-white">NotsipBook</div>
            <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.28em] text-cyan-200/70">
              Nexus access
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="nexus-glass hidden items-center gap-2 rounded-full px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-white/70 xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
            Universal identity · 1 NB = 1 RWF
          </div>

          <button
            type="button"
            onClick={() => setTour((value) => !value)}
            aria-pressed={tour}
            aria-label={tour ? "Pause guided tour" : "Start guided tour"}
            className="nexus-glass pointer-events-auto flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium text-white/80 transition hover:text-white sm:px-4"
          >
            {tour ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{tour ? "Pause tour" : "Guided tour"}</span>
          </button>

          <button
            type="button"
            onClick={() => setLighting((value) => (value === "night" ? "day" : "night"))}
            aria-label={lighting === "night" ? "Switch to daylight lighting" : "Switch to night lighting"}
            className="nexus-glass pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:text-white"
          >
            {lighting === "night" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Contextual room card */}
      <section
        className="nexus-glass nexus-room-card absolute left-3 right-3 top-[72px] z-20 rounded-2xl p-4 sm:left-5 sm:right-5 sm:p-5 lg:left-8 lg:right-auto lg:top-1/2 lg:w-[372px] lg:-translate-y-1/2 lg:rounded-3xl lg:p-6"
        style={{ "--accent": station.accent } as NexusStyle}
        aria-live="polite"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.28em] text-[color:var(--accent)]">
            {station.code} · {station.name}
          </span>
          <span className="font-mono text-[10px] tracking-[0.2em] text-white/40">
            {String(active + 1).padStart(2, "0")} / 0{NEXUS_STATIONS.length}
          </span>
        </div>
        <h1 className="mt-2.5 text-[21px] font-semibold leading-[1.14] tracking-tight text-white sm:text-[26px] lg:mt-3 lg:text-[32px]">
          {station.headline}
        </h1>
        <p className="mt-2 hidden text-[13px] leading-6 text-white/65 sm:block lg:text-sm">{station.body}</p>
        <ul className="mt-4 hidden space-y-2 md:block">
          {station.facts.map((fact) => (
            <li key={fact} className="flex items-start gap-2.5 text-[13px] leading-5 text-white/80">
              <span
                className="mt-[7px] h-1.5 w-1.5 flex-none rotate-45"
                style={{ background: "var(--accent)", boxShadow: "0 0 8px var(--accent)" }}
              />
              <span>{fact}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between gap-3 lg:hidden">
          <button type="button" onClick={() => setTerminalOpen(true)} className="nexus-cta">
            <Lock className="h-4 w-4" />
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
          <span className="hidden items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-white/40 sm:flex">
            <MoveVertical className="h-3.5 w-3.5" /> Scroll or swipe to walk
          </span>
        </div>
      </section>

      {/* Bottom dock / waypoint dial */}
      <nav
        className="nexus-glass absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-full p-1.5 sm:bottom-6 sm:gap-1"
        aria-label="Walkthrough rooms"
      >
        <button
          type="button"
          onClick={() => goTo(active - 1)}
          disabled={active === 0}
          aria-label="Previous room"
          className="nexus-dock-arrow"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        {NEXUS_STATIONS.map((item, index) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => goTo(index)}
              aria-current={active === index ? "step" : undefined}
              aria-label={`${item.name}: ${item.headline}`}
              data-active={active === index}
              className="nexus-dock-btn"
              style={{ "--accent": item.accent } as NexusStyle}
            >
              <Icon className="h-4 w-4" />
              <span className="hidden sm:inline">{item.short}</span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => goTo(active + 1)}
          disabled={active === LAST_STATION}
          aria-label="Next room"
          className="nexus-dock-arrow"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </nav>

      {/* Holographic deck map */}
      <aside
        className="nexus-glass absolute bottom-24 right-3 z-20 hidden w-[176px] rounded-2xl p-3 md:block lg:bottom-6 lg:left-8 lg:right-auto lg:w-[196px]"
        aria-label="Building map"
        style={{ "--accent": station.accent } as NexusStyle}
      >
        <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.24em] text-white/45">
          <span>Deck map</span>
          <span>Level 01</span>
        </div>
        <div className="relative mt-2 h-[86px] overflow-hidden rounded-lg border border-white/5 bg-[#040913]/55">
          <svg viewBox="0 0 160 86" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <path
              d="M10 74 L150 12 M10 62 L150 2 M10 74 L10 62 M150 12 L150 2"
              stroke="rgba(120,220,255,0.24)"
              strokeWidth="1"
              fill="none"
            />
            <path d="M10 68 L150 7" stroke="rgba(120,220,255,0.12)" strokeWidth="1" strokeDasharray="3 4" fill="none" />
            {NEXUS_STATIONS.map((item, index) => {
              const t = index / LAST_STATION
              const x = 16 + t * 128
              const y = 72 - t * 58
              return (
                <g
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Jump to ${item.name}`}
                  className="cursor-pointer outline-none"
                  onClick={() => goTo(index)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault()
                      goTo(index)
                    }
                  }}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={active === index ? 7 : 4.5}
                    fill="none"
                    stroke={item.accent}
                    strokeWidth="1.5"
                    opacity={active === index ? 1 : 0.55}
                  />
                  <circle cx={x} cy={y} r="1.9" fill={item.accent} />
                </g>
              )
            })}
          </svg>
          <span ref={mapDotRef} className="nexus-map-dot" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.18em] text-white/40">
          <span>Pos {String(active + 1).padStart(2, "0")}</span>
          <span className="text-[color:var(--accent)]">{station.short}</span>
        </div>
      </aside>

      {/* Mobile sheet backdrop */}
      {terminalOpen && (
        <button
          type="button"
          aria-label="Close access terminal"
          className="fixed inset-0 z-40 bg-[#02040b]/70 backdrop-blur-[3px] lg:hidden"
          onClick={() => setTerminalOpen(false)}
        />
      )}

      {/* Access terminal (login / register) */}
      <aside
        id="nexus-access-terminal"
        data-nexus-terminal=""
        data-open={terminalOpen ? "true" : "false"}
        aria-label="Access terminal"
        className={cn(
          "nexus-glass nexus-terminal fixed inset-x-3 bottom-3 z-50 flex max-h-[88dvh] flex-col overflow-hidden rounded-3xl lg:bottom-[92px] lg:left-auto lg:right-6 lg:top-[88px] lg:z-30 lg:max-h-none lg:w-[396px]",
          terminalLive && "nexus-terminal-live",
        )}
        style={{ "--accent": terminalLive ? "#ffcf6b" : "#38e8ff" } as NexusStyle}
      >
        <div className="flex flex-none items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
          <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.26em] text-white/70">
            <span className="nexus-status-dot" />
            Access terminal
          </div>
          <button
            type="button"
            onClick={() => setTerminalOpen(false)}
            aria-label="Close access terminal"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 transition hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          <AuthTerminal mode={mode} nextPath={nextPath} />
        </div>
      </aside>
    </div>
  )
}
