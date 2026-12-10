import { describe, expect, it } from "vitest"
import { TRACKS } from "../content/tracks"
import { createRun, hazardClusters, settleRun, stepRun } from "./runner"

describe("runner", () => {
  it("keeps a safe lane in every hazard cluster", () => {
    for (const track of TRACKS) {
      const ids = track.entities.map((entity) => entity.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const cluster of hazardClusters(track)) {
        expect(cluster.length).toBeLessThan(3)
      }
      for (const entity of track.entities) {
        expect(entity.z).toBeGreaterThan(20)
        expect(entity.z).toBeLessThan(track.length)
      }
    }
  })

  it("changes lanes once per input and pays a clean finish", () => {
    const track = TRACKS[0]!
    let state = createRun()
    const moved = stepRun(state, track, { move: -1 }, 0.016)
    expect(moved.state.lane).toBe(0)
    state = moved.state
    const held = stepRun(state, track, { move: 0 }, 0.016)
    expect(held.state.lane).toBe(0)

    state = { ...createRun(), z: track.length - 1, status: "running" }
    const finished = stepRun(state, track, { move: 0 }, 0.2)
    expect(finished.state.status).toBe("finished")
    const payout = settleRun(finished.state, track)
    expect(payout.clean).toBe(true)
    expect(payout.coins).toBeGreaterThan(120)
  })

  it("lets mud tires roll through mud without slowing", () => {
    const track = {
      ...TRACKS[0]!,
      entities: [{ id: "m", kind: "mud" as const, lane: 1 as const, z: 1 }],
      length: 100,
      speed: 80,
    }
    const withKit = stepRun(createRun({ mudProof: true }), track, { move: 0 }, 0.3)
    expect(withKit.state.mud).toBe(0)
    expect(withKit.events.some((event) => event.type === "mud")).toBe(false)
    const without = stepRun(createRun(), track, { move: 0 }, 0.3)
    expect(without.state.mud).toBeGreaterThan(0)
  })

  it("lets a real lift clear rocks but not barriers", () => {
    const rocks = {
      ...TRACKS[0]!,
      entities: [{ id: "r", kind: "rock" as const, lane: 1 as const, z: 1 }],
      length: 100,
      speed: 80,
    }
    const cleared = stepRun(createRun({ rockClearance: true }), rocks, { move: 0 }, 0.3)
    expect(cleared.state.hits).toBe(0)
    expect(cleared.events.some((event) => event.type === "clear")).toBe(true)
    const barriers = {
      ...TRACKS[0]!,
      entities: [{ id: "b", kind: "barrier" as const, lane: 1 as const, z: 1 }],
      length: 100,
      speed: 80,
    }
    const hit = stepRun(createRun({ rockClearance: true }), barriers, { move: 0 }, 0.3)
    expect(hit.state.hits).toBe(1)
  })

  it("lets a steel bumper absorb exactly one hit per run", () => {
    const track = {
      ...TRACKS[0]!,
      entities: [
        { id: "a", kind: "rock" as const, lane: 1 as const, z: 1 },
        { id: "b", kind: "rock" as const, lane: 1 as const, z: 52 },
      ],
      length: 200,
      speed: 80,
    }
    const first = stepRun(createRun({ guard: true }), track, { move: 0 }, 0.3)
    expect(first.state.hits).toBe(0)
    expect(first.state.guardUsed).toBe(true)
    expect(first.events.some((event) => event.type === "guard")).toBe(true)
    const second = stepRun({ ...first.state, z: 50, invuln: 0 }, track, { move: 0 }, 0.3)
    expect(second.state.hits).toBe(1)
  })

  it("pays night coin lines double only with a light bar", () => {
    const night = TRACKS.find((track) => track.id === "northline-night")!
    const track = {
      ...night,
      entities: [{ id: "c", kind: "coin" as const, lane: 1 as const, z: 1 }],
      length: 100,
      speed: 80,
    }
    expect(stepRun(createRun({ lightBar: true }), track, { move: 0 }, 0.3).state.coins).toBe(2)
    expect(stepRun(createRun(), track, { move: 0 }, 0.3).state.coins).toBe(1)
    const day = { ...track, night: false }
    expect(stepRun(createRun({ lightBar: true }), day, { move: 0 }, 0.3).state.coins).toBe(1)
  })

  it("counts a rock only in the truck's lane and then grants invulnerability", () => {
    const track = {
      ...TRACKS[0]!,
      entities: [
        { id: "a", kind: "rock" as const, lane: 1 as const, z: 1 },
        { id: "b", kind: "rock" as const, lane: 1 as const, z: 2 },
        { id: "c", kind: "rock" as const, lane: 0 as const, z: 1.5 },
      ],
      length: 100,
      speed: 80,
    }
    const first = stepRun(createRun(), track, { move: 0 }, 0.3)
    expect(first.events.some((event) => event.type === "hit")).toBe(true)
    expect(first.state.hits).toBe(1)
  })
})
