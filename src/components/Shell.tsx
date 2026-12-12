import { Flag, ShoppingBag, Truck } from "lucide-react"
import { useEffect } from "react"
import { formatCount } from "../lib/format"
import { playSfx, resumeAudio, suspendAudio, unlockAudio } from "../game/sfx"
import { useGame, type Tab } from "../game/store"
import { GarageScreen } from "./GarageScreen"
import { PlayScreen } from "./PlayScreen"
import { StoreScreen } from "./StoreScreen"

const TABS: { id: Tab; label: string; icon: typeof Truck }[] = [
  { id: "garage", label: "Garage", icon: Truck },
  { id: "play", label: "Play", icon: Flag },
  { id: "store", label: "Store", icon: ShoppingBag },
]

export function Shell() {
  const tab = useGame((s) => s.tab)
  const setTab = useGame((s) => s.setTab)
  const runActive = useGame((s) => s.runActive)
  const coins = useGame((s) => s.coins)
  const cores = useGame((s) => s.cores)
  const sound = useGame((s) => s.sound)
  const toggleSound = useGame((s) => s.toggleSound)
  const toasts = useGame((s) => s.toasts)
  const dismissToast = useGame((s) => s.dismissToast)
  useEffect(() => {
    // Phones keep audio locked until a tap. Every tap and key press tries the
    // lock again, which also brings sound back after a phone call or a trip
    // to another app.
    const unlock = () => unlockAudio()
    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (useGame.getState().runActive) return
      if (target.closest("button, a")) playSfx(useGame.getState().sound, "tap", 1, 0.7)
    }
    const onVisibility = () => {
      if (document.hidden) suspendAudio()
      else resumeAudio()
    }
    window.addEventListener("pointerdown", unlock, true)
    window.addEventListener("keydown", unlock, true)
    window.addEventListener("click", onClick, true)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("pointerdown", unlock, true)
      window.removeEventListener("keydown", unlock, true)
      window.removeEventListener("click", onClick, true)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])
  useEffect(() => {
    if (!toasts.length) return
    const timers = toasts.map((toast) => window.setTimeout(() => dismissToast(toast.id), 3400))
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [toasts, dismissToast])
  return (
    <div className="flex h-dvh flex-col bg-ink text-cream">
      {runActive ? null : (
        <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
          <div className="min-w-0">
            <p className="font-display text-2xl leading-none tracking-wide">TRUCK APP</p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Omnipresent Games</p>
            <a
              href={`${import.meta.env.BASE_URL}godot/`}
              className="mt-1 inline-flex min-h-8 items-center text-[11px] font-semibold uppercase tracking-[0.16em] text-copper"
            >
              Play the 3D game
            </a>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-sm">
            <span className="whitespace-nowrap rounded-full bg-panel px-3 py-1 font-semibold text-copper">{formatCount(coins)}</span>
            <span className="whitespace-nowrap rounded-full bg-panel px-3 py-1 font-semibold text-copper-2">{formatCount(cores)} Cores</span>
            <button
              type="button"
              aria-label={sound ? "Turn sound off" : "Turn sound on"}
              aria-pressed={sound}
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-panel ${sound ? "text-cream" : "text-muted"}`}
              onClick={toggleSound}
            >
              <SpeakerIcon on={sound} />
            </button>
          </div>
        </header>
      )}
      <main className="min-h-0 flex-1">
        <div className={tab === "garage" ? "h-full" : "hidden"} aria-hidden={tab !== "garage"}>
          <GarageScreen active={tab === "garage"} />
        </div>
        {tab === "play" ? <PlayScreen /> : null}
        {tab === "store" ? <StoreScreen /> : null}
      </main>
      {/* A run takes the whole screen. The tab bar comes back with the result. */}
      {runActive ? null : (
        <nav className="grid shrink-0 grid-cols-3 border-t border-white/10 bg-ink/95 pb-[env(safe-area-inset-bottom)]">
          {TABS.map((item) => {
            const Icon = item.icon
            const current = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-current={current ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${current ? "text-copper" : "text-muted"}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={20} />
                {item.label}
              </button>
            )
          })}
        </nav>
      )}
      {/* Toasts sit just above the tab bar, clear of the header and the coin counts. */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-40 flex flex-col items-center gap-2"
      >
        {toasts.map((toast) => (
          <button
            key={toast.id}
            type="button"
            className="pointer-events-auto max-w-sm rounded-full bg-cream px-4 py-2 text-sm font-medium text-ink shadow-lg"
            onClick={() => dismissToast(toast.id)}
          >
            {toast.text}
          </button>
        ))}
      </div>
    </div>
  )
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4V5Z" fill="currentColor" />
      {on ? (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </>
      ) : (
        <>
          <path d="m16 9 5 6" />
          <path d="m21 9-5 6" />
        </>
      )}
    </svg>
  )
}
