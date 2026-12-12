import { useEffect, useRef, useState, type PointerEvent } from "react"
import { paintById, partById } from "../content/catalog"
import { DAILY_REWARDS } from "../content/quests"
import { TRACKS } from "../content/tracks"
import type { Loadout } from "../content/types"
import { drawRun, type Dust, type RunLook } from "../game/drawRun"
import { previewStreak, questViews, truckUnlocked, unlockQuestFor, weeklyView } from "../game/logic"
import { bailRun, createRun, previewCoins, settleRun, stepRun, type RunKit, type RunPayout, type RunState } from "../game/runner"
import { playSfx, setEngineEnabled, setEngineSpeed, setMusicEnabled, startEngine, startMusic, stopEngine, stopMusic, unlockAudio } from "../game/sfx"
import { useGame } from "../game/store"
import { formatCount } from "../lib/format"
import { Button } from "./ui/button"

function kitOf(loadout: Loadout | undefined): RunKit {
  const tire = partById(loadout?.tire ?? "ti-hwy")
  const lift = partById(loadout?.lift ?? "lf-0")
  const bumper = partById(loadout?.bumper ?? "bp-factory")
  const light = partById(loadout?.light ?? "lt-pods")
  return {
    mudProof: tire?.slot === "tire" && tire.look.tread === "mud",
    rockClearance: lift?.slot === "lift" && lift.look.inches >= 4,
    guard: bumper?.slot === "bumper" && bumper.look.kind !== "factory",
    lightBar: light?.slot === "light" && (light.look.kind === "bar" || light.look.kind === "dual"),
  }
}

function lookOf(loadout: Loadout | undefined): RunLook {
  const paint = paintById(loadout?.paint ?? "copper")?.hex ?? "#c4622d"
  const tire = partById(loadout?.tire ?? "ti-hwy")
  const lift = partById(loadout?.lift ?? "lf-0")
  const light = partById(loadout?.light ?? "lt-pods")
  const spoiler = partById(loadout?.spoiler ?? "sp-none")
  const wrap = partById(loadout?.wrap ?? "wr-clean")
  return {
    paint,
    accent: wrap?.slot === "wrap" ? wrap.look.accent : "#ff8a3d",
    lift: lift?.slot === "lift" ? lift.look.amount : 0,
    tireScale: tire?.slot === "tire" ? tire.look.radius / 0.38 : 1,
    light: light?.slot === "light" ? light.look.kind : "pods",
    spoiler: spoiler?.slot === "spoiler" ? spoiler.look.kind : "none",
    stripe: wrap?.slot === "wrap" && wrap.look.kind !== "clean",
  }
}

export function PlayScreen() {
  const [trackId, setTrackId] = useState(TRACKS[0]!.id)
  const [phase, setPhase] = useState<"lobby" | "run" | "result">("lobby")
  const [summary, setSummary] = useState<RunPayout | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const track = TRACKS.find((item) => item.id === trackId) ?? TRACKS[0]!
  if (phase === "run") {
    return (
      <RunView
        track={track}
        onDone={(payout, questNotes) => {
          setSummary(payout)
          setNotes(questNotes)
          setPhase("result")
        }}
      />
    )
  }
  if (phase === "result" && summary) {
    return (
      <div className="mx-auto flex h-full max-w-xl flex-col justify-center gap-4 p-5">
        <p className="text-xs uppercase tracking-[0.16em] text-copper">{track.name}</p>
        <h1 className="font-display text-5xl leading-none">
          {summary.clean ? "Clean line" : summary.finished ? "You made the end" : summary.status === "bailed" ? "You pulled off" : "The wash got you"}
        </h1>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Meters" value={formatCount(summary.distance)} />
          <Stat label="Hits" value={String(summary.hits)} />
          <Stat label="Coins" value={formatCount(summary.coins)} />
        </dl>
        {notes.length ? <ul className="space-y-1 text-sm text-muted">{notes.map((note) => <li key={note}>{note}</li>)}</ul> : null}
        <Button onClick={() => setPhase("run")}>Ride again</Button>
        <Button variant="secondary" onClick={() => setPhase("lobby")}>Trail board</Button>
      </div>
    )
  }
  return <Lobby trackId={trackId} onTrack={setTrackId} onStart={() => setPhase("run")} />
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-panel p-3">
      <dt className="text-[11px] uppercase tracking-wider text-muted">{label}</dt>
      <dd className="font-display text-3xl">{value}</dd>
    </div>
  )
}

function Lobby({ trackId, onTrack, onStart }: { trackId: string; onTrack: (id: string) => void; onStart: () => void }) {
  const state = useGame()
  const today = localDay()
  const streak = previewStreak(state, today)
  const reward = DAILY_REWARDS[(Math.max(1, streak) - 1) % DAILY_REWARDS.length]
  const claimed = state.stats.lastDaily === today
  const quests = questViews(state)
  const weekly = weeklyView(state, today)
  const currentLocked = !truckUnlocked(state, state.truckId)
  const currentQuest = currentLocked ? unlockQuestFor(state.truckId) : undefined
  const streakNote = claimed
    ? `Day ${state.stats.streak} claimed. Come back tomorrow to keep the streak.`
    : streak > 1
      ? `Day ${streak} of your streak is ready to claim.`
      : "Claim today's reward to start a streak."
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col">
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
        <div className="rounded-3xl border border-white/10 bg-panel p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-copper">Daily bay</p>
              <h2 className="font-display text-3xl leading-none">{reward?.label}</h2>
              <p className="mt-1 text-sm text-muted">{streakNote}</p>
            </div>
            <Button disabled={claimed} onClick={() => state.claimDaily()}>
              {claimed ? "Claimed" : "Claim"}
            </Button>
          </div>
        </div>
        <div className="mt-3 rounded-3xl border border-white/10 bg-panel p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-copper">Weekly quest</p>
              <h2 className="font-display text-3xl leading-none">{weekly.title}</h2>
              <p className="mt-1 text-sm text-muted">
                {weekly.detail} {formatCount(weekly.value)} of {formatCount(weekly.goal)} m this week · +{formatCount(weekly.rewardCoins)} coins.
              </p>
            </div>
            <Button disabled={!weekly.ready} onClick={() => state.claimWeekly()}>
              {weekly.claimed ? "Claimed" : "Claim"}
            </Button>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink">
            <div className="h-full bg-copper" style={{ width: `${Math.min(100, (weekly.value / weekly.goal) * 100)}%` }} />
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-3xl">Trails</h2>
          <div className="flex gap-2">
            <button
              type="button"
              aria-pressed={state.sound}
              className={`min-h-9 rounded-full px-3 text-xs font-semibold ${state.sound ? "bg-panel-2 text-cream" : "bg-panel text-muted"}`}
              onClick={() => state.toggleSound()}
            >
              Sound {state.sound ? "on" : "off"}
            </button>
            <button
              type="button"
              aria-pressed={state.music}
              disabled={!state.sound}
              className={`min-h-9 rounded-full px-3 text-xs font-semibold disabled:opacity-40 ${state.music && state.sound ? "bg-panel-2 text-cream" : "bg-panel text-muted"}`}
              onClick={() => state.toggleMusic()}
            >
              Music {state.music && state.sound ? "on" : "off"}
            </button>
          </div>
        </div>
        <p className="text-sm text-muted">Best haul {formatCount(state.stats.bestCoins)} coins · {formatCount(state.stats.bestDistance)} m</p>
        <div className="mt-3 grid gap-3">
          {TRACKS.map((trail) => {
            const locked =
              state.stats.finishes < trail.unlockFinishes ||
              state.stats.gulchFinishes < (trail.unlockGulchFinishes ?? 0)
            const selected = trail.id === trackId
            const lockNote =
              trail.unlockGulchFinishes && state.stats.gulchFinishes < trail.unlockGulchFinishes
                ? "Finish Gulch to open this run."
                : `Finish any trail ${trail.unlockFinishes} time${trail.unlockFinishes === 1 ? "" : "s"} to open this route.`
            return (
              <button
                key={trail.id}
                type="button"
                disabled={locked}
                aria-pressed={selected}
                onClick={() => onTrack(trail.id)}
                className={`rounded-3xl border p-4 text-left ${selected ? "border-copper bg-panel" : "border-white/10 bg-panel-2"} disabled:opacity-50`}
              >
                <p className="font-display text-2xl leading-none">{trail.name}</p>
                <p className="mt-1 text-sm text-muted">{locked ? lockNote : trail.blurb}</p>
              </button>
            )
          })}
        </div>
        <h2 className="mt-6 font-display text-3xl">Quests</h2>
        <ul className="mt-2 space-y-2 pb-4">
          {quests.map((quest) => (
            <li key={quest.id} className="rounded-2xl bg-panel p-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold">{quest.title}</p>
                <p className="text-xs text-muted">{quest.done ? "Done" : `${quest.value}/${quest.goal}`}</p>
              </div>
              <p className="text-sm text-muted">{quest.detail}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink">
                <div className="h-full bg-copper" style={{ width: `${(quest.value / quest.goal) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      {/* The Run button stays put under the list, so it is always one tap away. */}
      <div className="shrink-0 border-t border-white/10 bg-ink/95 px-4 py-3">
        <Button className="w-full" size="lg" disabled={currentLocked} onClick={onStart}>
          {currentLocked ? "Current truck is locked" : `Run ${TRACKS.find((item) => item.id === trackId)?.name}`}
        </Button>
        {currentLocked && currentQuest ? (
          <p className="mt-2 text-sm text-muted">
            Quest: {currentQuest.title} — {currentQuest.detail} Pick an unlocked truck in the garage to run.
          </p>
        ) : null}
      </div>
    </div>
  )
}

function localDay() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

/** Seconds each number of the 3-2-1 stays up before the run starts. */
const COUNT_STEP = 0.7

function buzz(pattern: number | number[]) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern)
  } catch {
    // Not every phone allows it. The run goes on without it.
  }
}

type LaneTouch = { id: number; x: number; y: number; steered: boolean }

function RunView({ track, onDone }: { track: (typeof TRACKS)[number]; onDone: (payout: RunPayout, notes: string[]) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const loadout = useGame((s) => s.loadouts[s.truckId])
  const stateRef = useRef<RunState>(createRun(kitOf(loadout)))
  const inputRef = useRef<-1 | 0 | 1>(0)
  const touchRef = useRef<LaneTouch | null>(null)
  const countRef = useRef(COUNT_STEP * 3)
  const pausedRef = useRef(false)
  const settled = useRef(false)
  const dust = useRef<Dust[]>([])
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const look = lookOf(loadout)
  const lookRef = useRef(look)
  const hudZ = useRef(0)
  lookRef.current = look
  const sound = useGame((s) => s.sound)
  const music = useGame((s) => s.music)
  const soundRef = useRef(sound)
  soundRef.current = sound
  const [paused, setPaused] = useState(false)
  const [count, setCount] = useState(3)
  const [hint, setHint] = useState(true)
  const [hud, setHud] = useState({ distance: 0, coins: 0, hits: 3, progress: 0 })

  const setPause = (next: boolean) => {
    if (settled.current) return
    pausedRef.current = next
    setPaused(next)
  }

  useEffect(() => {
    useGame.getState().setRunActive(true)
    unlockAudio()
    startEngine(soundRef.current)
    startMusic(soundRef.current && useGame.getState().music)
    playSfx(soundRef.current, "tick")
    const timer = window.setTimeout(() => setHint(false), 6000)
    return () => {
      window.clearTimeout(timer)
      stopEngine()
      stopMusic()
      useGame.getState().setRunActive(false)
      if (!settled.current && stateRef.current.z > 20) {
        settled.current = true
        useGame.getState().applyRun(settleRun(bailRun(stateRef.current), track), true)
      }
    }
  }, [track])

  // Paused means quiet: the engine and the music both drop out.
  useEffect(() => {
    setEngineEnabled(sound && !paused)
    setMusicEnabled(sound && music && !paused)
  }, [sound, music, paused])

  // Leaving the tab or the app pauses the run instead of crashing the truck.
  useEffect(() => {
    const hold = () => {
      if (settled.current) return
      pausedRef.current = true
      setPaused(true)
    }
    const onVisibility = () => {
      if (document.hidden) hold()
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("blur", hold)
    window.addEventListener("pagehide", hold)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("blur", hold)
      window.removeEventListener("pagehide", hold)
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const parent = canvas.parentElement
    if (!parent) return
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75)
      canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr))
      canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr))
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(parent)
    let frame = 0
    let last = performance.now()
    let hudAt = 0
    const loop = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      if (!pausedRef.current && !settled.current) {
        if (countRef.current > 0) {
          // 3, 2, 1: the trail is on screen, the truck waits, lane taps are dropped.
          const before = Math.ceil(countRef.current / COUNT_STEP)
          countRef.current -= dt
          const after = Math.max(0, Math.ceil(countRef.current / COUNT_STEP))
          inputRef.current = 0
          if (after !== before) {
            playSfx(soundRef.current, after > 0 ? "tick" : "go")
            setCount(after)
          }
        } else {
          const move = inputRef.current
          inputRef.current = 0
          const laneBefore = stateRef.current.lane
          const stepped = stepRun(stateRef.current, track, { move }, dt)
          stateRef.current = stepped.state
          if (stepped.state.lane !== laneBefore) playSfx(soundRef.current, "lane")
          for (const event of stepped.events) {
            if (event.type === "coin") playSfx(soundRef.current, "coin")
            if (event.type === "mud") playSfx(soundRef.current, "mud")
            if (event.type === "boost") playSfx(soundRef.current, "boost")
            if (event.type === "clear") playSfx(soundRef.current, "clear")
            if (event.type === "finish") playSfx(soundRef.current, "finish")
            if (event.type === "guard") {
              playSfx(soundRef.current, "guard")
              buzz(30)
            }
            if (event.type === "hit") {
              playSfx(soundRef.current, "hit")
              buzz(60)
            }
            if (event.type === "crash") {
              playSfx(soundRef.current, "crash")
              buzz([80, 40, 140])
            }
          }
          if (stepped.state.status !== "running") {
            settled.current = true
            stopEngine()
            stopMusic()
            const payout = settleRun(stepped.state, track)
            const questNotes = useGame.getState().applyRun(payout, false)
            onDoneRef.current(payout, questNotes)
            return
          }
        }
      }
      const ctx = canvas.getContext("2d")
      if (ctx) {
        const dpr = canvas.width / Math.max(1, canvas.clientWidth)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        drawRun(ctx, canvas.clientWidth, canvas.clientHeight, stateRef.current, track, lookRef.current, now / 1000, dust.current)
      }
      if (now - hudAt > 100) {
        const dz = stateRef.current.z - hudZ.current
        const interval = Math.max(0.001, (now - hudAt) / 1000)
        hudZ.current = stateRef.current.z
        hudAt = now
        setEngineSpeed(dz / interval / (track.speed * 1.45))
        setHud({
          distance: Math.floor(stateRef.current.z),
          coins: previewCoins(stateRef.current),
          hits: 3 - stateRef.current.hits,
          progress: Math.min(1, stateRef.current.z / track.length),
        })
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [track])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") inputRef.current = -1
      if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") inputRef.current = 1
      if (event.key === "Escape" || event.key === "p" || event.key === "P") {
        if (settled.current) return
        pausedRef.current = !pausedRef.current
        setPaused(pausedRef.current)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Touch: a sideways swipe changes lanes as soon as it travels far enough,
  // and a plain tap steers toward the half it landed on when the finger lifts.
  // A mouse steers on the click itself. Same rules as the Godot build.
  const steerToward = (clientX: number, target: HTMLCanvasElement) => {
    const rect = target.getBoundingClientRect()
    inputRef.current = clientX - rect.left < rect.width / 2 ? -1 : 1
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "mouse") {
      steerToward(event.clientX, event.currentTarget)
      return
    }
    touchRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, steered: false }
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const touch = touchRef.current
    if (!touch || touch.id !== event.pointerId || touch.steered) return
    const dx = event.clientX - touch.x
    const dy = event.clientY - touch.y
    const threshold = Math.max(36, event.currentTarget.clientWidth * 0.06)
    if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy)) {
      touch.steered = true
      inputRef.current = dx < 0 ? -1 : 1
    }
  }

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const touch = touchRef.current
    if (!touch || touch.id !== event.pointerId) return
    touchRef.current = null
    if (!touch.steered) steerToward(touch.x, event.currentTarget)
  }

  const onPointerCancel = (event: PointerEvent<HTMLCanvasElement>) => {
    if (touchRef.current?.id === event.pointerId) touchRef.current = null
  }

  const banner = count > 0 ? String(count) : hud.distance < 16 ? "Go" : null

  return (
    <div className="relative h-full select-none bg-[#1a120e]">
      <canvas
        ref={canvasRef}
        className="h-full w-full touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        aria-label="Trail run. Swipe, or tap the left or right half, to change lanes."
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/10">
        <div className="h-full bg-copper" style={{ width: `${hud.progress * 100}%` }} />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] flex justify-between px-4 text-cream">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em]">{track.name}</p>
          <p className="font-display text-4xl leading-none">{hud.distance} m</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-[0.16em]">This run</p>
          <p className="font-display text-4xl leading-none text-copper">{hud.coins}</p>
          <p className="text-xs" aria-label={`${hud.hits} of 3 hits left`}>
            {Array.from({ length: 3 }, (_, i) => (i < hud.hits ? "●" : "○")).join(" ")}
          </p>
        </div>
      </div>
      {banner && !paused ? (
        <p className="pointer-events-none absolute inset-x-0 top-[26%] text-center font-display text-8xl leading-none text-cream drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]">
          {banner}
        </p>
      ) : null}
      {hint && !paused ? (
        <p className="pointer-events-none absolute inset-x-4 bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.25rem))] text-center text-sm text-cream drop-shadow">
          Swipe or tap left or right to change lanes.
          <span className="hidden sm:inline"> Arrow keys work too.</span>
        </p>
      ) : null}
      {paused ? (
        <button
          type="button"
          className="absolute inset-0 grid place-items-center bg-ink/60 text-cream"
          onClick={() => setPause(false)}
        >
          <span>
            <span className="block font-display text-5xl leading-none">Paused</span>
            <span className="mt-2 block text-sm text-muted">Tap to keep going</span>
          </span>
        </button>
      ) : null}
      <div className="pointer-events-none absolute inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] flex justify-between">
        <Button
          variant="secondary"
          className="pointer-events-auto"
          onClick={() => {
            if (settled.current) return
            settled.current = true
            const payout = settleRun(bailRun(stateRef.current), track)
            const questNotes = useGame.getState().applyRun(payout, false)
            onDoneRef.current(payout, questNotes)
          }}
        >
          Pull off
        </Button>
        <Button variant="secondary" className="pointer-events-auto" onClick={() => setPause(!pausedRef.current)}>
          {paused ? "Resume" : "Pause"}
        </Button>
      </div>
    </div>
  )
}
