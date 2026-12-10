import { describe, expect, it } from "vitest"
import { PARTS, STARTER_TRUCK_IDS, TRUCKS, isFreePart, paintById, partById, truckById } from "./catalog"
import { PRODUCTS } from "./products"
import { QUESTS } from "./quests"
import { TRACKS } from "./tracks"

describe("catalog", () => {
  it("ships at least 25 parts and fifteen fictional trucks", () => {
    expect(PARTS.length).toBeGreaterThanOrEqual(25)
    expect(TRUCKS).toHaveLength(15)
    expect(new Set(PARTS.map((part) => part.id)).size).toBe(PARTS.length)
    expect(new Set(TRUCKS.map((truck) => truck.id)).size).toBe(TRUCKS.length)
    for (const id of STARTER_TRUCK_IDS) expect(truckById(id)).toBeTruthy()
  })

  it("gives every non-starter truck exactly one unlock quest", () => {
    const rewarded = QUESTS.flatMap((quest) => (quest.rewardTruckId ? [quest.rewardTruckId] : []))
    const unlockable = TRUCKS.map((truck) => truck.id).filter((id) => !STARTER_TRUCK_IDS.includes(id))
    expect(new Set(rewarded).size).toBe(rewarded.length)
    expect([...rewarded].sort()).toEqual([...unlockable].sort())
  })

  it("gives every paid part a coin price so it can be earned", () => {
    for (const part of PARTS) {
      if (part.rarity !== "common") expect(part.coins).toBeGreaterThan(0)
      if (part.coins > 0) expect(part.cores).toBeGreaterThan(0)
      if (isFreePart(part)) expect(part.rarity).toBe("common")
    }
  })

  it("keeps store kits as named parts that also have coin prices", () => {
    for (const product of PRODUCTS) {
      for (const id of product.grants.partIds ?? []) {
        const part = partById(id)
        expect(part, id).toBeTruthy()
        expect(part?.coins).toBeGreaterThan(0)
      }
    }
  })

  it("points quests and truck paints at real ids", () => {
    for (const quest of QUESTS) {
      if (quest.rewardPartId) expect(partById(quest.rewardPartId)?.coins).toBeGreaterThan(0)
      if (quest.rewardTruckId) expect(truckById(quest.rewardTruckId), quest.id).toBeTruthy()
    }
    for (const truck of TRUCKS) expect(paintById(truck.paint)).toBeTruthy()
  })

  it("sells the sleek rims for coins in the wheel slot", () => {
    for (const id of ["wh-aero", "wh-blade", "wh-split", "wh-mono"]) {
      const part = partById(id)
      expect(part?.slot).toBe("wheel")
      expect(part?.coins).toBeGreaterThan(0)
      expect(part?.cores).toBeGreaterThan(0)
    }
  })

  it("uses four distinct tracks, one of them a night run", () => {
    expect(TRACKS.map((track) => track.id)).toEqual([
      "switchback",
      "gulch",
      "veldt-crossing",
      "northline-night",
    ])
    expect(TRACKS.filter((track) => track.night).map((track) => track.id)).toEqual(["northline-night"])
  })
})
