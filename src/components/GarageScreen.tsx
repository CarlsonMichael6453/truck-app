import { ChevronLeft, ChevronRight } from "lucide-react"
import { useState } from "react"
import {
  CATEGORIES,
  FINISHES,
  PAINTS,
  PARTS,
  RARITY_COLOR,
  TRUCKS,
  isFreePart,
  paintById,
  partsFor,
  rarityLabel,
  truckById,
} from "../content/catalog"
import type { CategoryId, Rarity } from "../content/types"
import { formatCount } from "../lib/format"
import { unlockQuestFor } from "../game/logic"
import { useGame } from "../game/store"
import { captureTruckImage } from "../three/capture"
import { GarageScene, type GarageView } from "../three/GarageScene"
import { Postcard } from "./Postcard"
import { Button } from "./ui/button"

const VIEW_BUTTONS: { id: GarageView; label: string }[] = [
  { id: "orbit", label: "Orbit" },
  { id: "front", label: "Front" },
  { id: "bed", label: "Bed" },
  { id: "wheel", label: "Wheel" },
]

function hasWebGL() {
  try {
    const canvas = document.createElement("canvas")
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"))
  } catch {
    return false
  }
}

export function GarageScreen({ active }: { active: boolean }) {
  const truckId = useGame((s) => s.truckId)
  const loadout = useGame((s) => s.loadouts[s.truckId])
  const owned = useGame((s) => s.owned)
  const trucksOwned = useGame((s) => s.trucks)
  const coins = useGame((s) => s.coins)
  const cores = useGame((s) => s.cores)
  const seenIntro = useGame((s) => s.seenIntro)
  const selectTruck = useGame((s) => s.selectTruck)
  const setPaint = useGame((s) => s.setPaint)
  const setFinish = useGame((s) => s.setFinish)
  const equip = useGame((s) => s.equip)
  const buy = useGame((s) => s.buy)
  const dismissIntro = useGame((s) => s.dismissIntro)
  const setTab = useGame((s) => s.setTab)
  const [category, setCategory] = useState<CategoryId>("paint")
  const [view, setView] = useState<GarageView>("orbit")
  const [postcard, setPostcard] = useState<string | null>(null)
  const [webgl] = useState(hasWebGL)
  const truck = truckById(truckId) ?? TRUCKS[0]
  if (!truck || !loadout) return null
  const locked = !trucksOwned.includes(truck.id)
  const unlockQuest = locked ? unlockQuestFor(truck.id) : undefined
  const index = TRUCKS.findIndex((item) => item.id === truck.id)
  const equipped = loadout[category === "paint" ? "wheel" : category]
  return (
    <div className="garage-root">
      <div className="garage-bay">
        {webgl ? (
          <GarageScene spec={truck} loadout={loadout} active={active} view={view} onFreeLook={() => setView("orbit")} />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-sm text-muted">
            This browser can't open the 3D bay. Parts and the trail still work.
          </div>
        )}
        {webgl ? (
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            {VIEW_BUTTONS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={view === item.id}
                onClick={() => setView(item.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${view === item.id ? "bg-copper text-ink" : "bg-ink/70 text-cream"}`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                const shot = captureTruckImage()
                if (shot) setPostcard(shot)
              }}
              className="rounded-full bg-ink/70 px-3 py-1.5 text-xs font-semibold text-cream"
            >
              Postcard
            </button>
          </div>
        ) : null}
        {locked ? (
          <p className="absolute right-3 top-3 rounded-full bg-ink/80 px-3 py-1.5 text-xs font-semibold text-copper">Locked</p>
        ) : null}
        {postcard ? <Postcard image={postcard} onClose={() => setPostcard(null)} /> : null}
        {webgl && seenIntro ? (
          <p className="pointer-events-none absolute bottom-3 left-4 text-xs text-cream/80">Drag to look · pinch to zoom</p>
        ) : null}
        {seenIntro ? null : (
          <div className="absolute inset-x-3 bottom-3 rounded-3xl border border-white/10 bg-ink/90 p-4 shadow-xl">
            <p className="text-xs uppercase tracking-[0.16em] text-copper">Prototype bay</p>
            <p className="mt-1 text-sm text-cream">
              Fictional trucks, a trail that pays coins, and a test register. Nothing here charges a card.
            </p>
            <Button className="mt-3" onClick={dismissIntro}>
              Roll in
            </Button>
          </div>
        )}
      </div>
      {/* One panel that scrolls up and down. Nothing in it needs a sideways swipe to reach. */}
      <section className="garage-panel border-t border-white/10 bg-panel">
        <div className="flex items-center justify-between gap-2 px-3 pt-3">
          <button type="button" aria-label="Previous truck" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-panel-2" onClick={() => selectTruck(TRUCKS[(index + TRUCKS.length - 1) % TRUCKS.length]!.id)}>
            <ChevronLeft />
          </button>
          <div className="min-w-0 text-center">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted">{truck.brand}</p>
            <h1 className="font-display text-3xl leading-none">{truck.model}</h1>
            <p className="text-xs text-copper">
              {truck.role} · {index + 1} of {TRUCKS.length}
            </p>
          </div>
          <button type="button" aria-label="Next truck" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-panel-2" onClick={() => selectTruck(TRUCKS[(index + 1) % TRUCKS.length]!.id)}>
            <ChevronRight />
          </button>
        </div>
        <p className="px-4 pt-2 text-sm text-muted">{truck.blurb}</p>
        {locked ? (
          <p className="mx-4 mt-2 rounded-2xl border border-copper/40 bg-panel-2 px-3 py-2 text-sm text-cream">
            Locked.{" "}
            {unlockQuest
              ? `Quest: ${unlockQuest.title} — ${unlockQuest.detail}`
              : "Earn it on the trail to bring it into the bay."}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 px-3 py-3">
          {CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={category === item.id}
              onClick={() => setCategory(item.id)}
              className={`min-h-9 rounded-full px-3 py-2 text-xs font-semibold ${category === item.id ? "bg-copper text-ink" : "bg-panel-2 text-cream"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="px-3 pb-4">
          {category === "paint" ? (
            <div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-4">
                {PAINTS.map((paint) => (
                  <button
                    key={paint.id}
                    type="button"
                    disabled={locked}
                    aria-label={paint.name}
                    aria-pressed={loadout.paint === paint.id}
                    onClick={() => setPaint(paint.id)}
                    className={`h-14 rounded-2xl border-2 ${loadout.paint === paint.id ? "border-copper" : "border-transparent"}`}
                    style={{ background: paint.hex }}
                  />
                ))}
              </div>
              <p className="mt-3 text-sm">{paintById(loadout.paint)?.name}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {FINISHES.map((finish) => (
                  <button
                    key={finish.id}
                    type="button"
                    disabled={locked}
                    aria-pressed={loadout.finish === finish.id}
                    onClick={() => setFinish(finish.id)}
                    className={`min-h-9 rounded-full px-3 py-2 text-xs font-semibold ${loadout.finish === finish.id ? "bg-cream text-ink" : "bg-panel-2"}`}
                  >
                    {finish.name}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="garage-parts">
              {partsFor(category).map((part) => {
                const have = owned.includes(part.id)
                const on = equipped === part.id
                return (
                  <article
                    key={part.id}
                    className={`flex min-w-0 flex-col rounded-2xl border bg-panel-2 p-3 ${part.rarity === "legendary" ? "legend-sheen" : ""} ${on ? "border-copper" : "border-white/10"}`}
                  >
                    <p className="text-[10px] uppercase tracking-[0.14em]" style={{ color: RARITY_COLOR[part.rarity as Rarity] }}>
                      {rarityLabel(part.rarity)}
                    </p>
                    <h2 className="font-display text-2xl leading-none">{part.name}</h2>
                    <p className="mt-1 mb-3 text-xs text-muted">{part.blurb}</p>
                    {have ? (
                      <Button size="sm" variant={on ? "secondary" : "default"} className="mt-auto" disabled={locked} onClick={() => equip(part.id)}>
                        {on ? "Equipped" : "Equip"}
                      </Button>
                    ) : (
                      <div className="mt-auto grid gap-2">
                        <Button size="sm" disabled={locked || (!isFreePart(part) && coins < part.coins)} onClick={() => buy(part.id, "coins")}>
                          {formatCount(part.coins)} coins
                        </Button>
                        <Button size="sm" variant="secondary" disabled={locked || cores < part.cores} onClick={() => buy(part.id, "cores")}>
                          {part.cores} Cores
                        </Button>
                        {cores < part.cores ? (
                          <button type="button" className="min-h-8 text-xs text-copper" onClick={() => setTab("store")}>
                            Get Cores
                          </button>
                        ) : null}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>
        <p className="px-4 pb-4 text-xs text-muted">
          {owned.length} of {PARTS.length} parts · {trucksOwned.length} of {TRUCKS.length} trucks in the bay
        </p>
      </section>
    </div>
  )
}
