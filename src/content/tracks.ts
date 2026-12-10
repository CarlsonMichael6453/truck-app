import type { Lane, Track, TrackEntity } from "./types"

function build(
  prefix: string,
  rows: Array<[TrackEntity["kind"], Lane, number] | ["coins", Lane, number, number, number]>,
): TrackEntity[] {
  const list: TrackEntity[] = []
  let n = 0
  const add = (kind: TrackEntity["kind"], lane: Lane, z: number) => {
    n += 1
    list.push({ id: `${prefix}-${kind}-${n}`, kind, lane, z })
  }
  for (const row of rows) {
    if (row[0] === "coins") {
      const [, lane, start, count, gap] = row
      for (let i = 0; i < count; i += 1) add("coin", lane, start + i * gap)
    } else {
      add(row[0], row[1], row[2])
    }
  }
  return list
}

export const TRACKS: Track[] = [
  {
    id: "switchback",
    name: "Switchback",
    blurb: "A dry riverbed with one safe lane at a time.",
    length: 1120,
    speed: 30,
    unlockFinishes: 0,
    entities: build("sw", [
      ["coins", 1, 70, 4, 18],
      ["coins", 0, 150, 2, 18],
      ["rock", 1, 200],
      ["coins", 2, 240, 3, 18],
      ["rock", 0, 310],
      ["coins", 2, 350, 2, 18],
      ["barrier", 2, 410],
      ["coins", 1, 450, 2, 18],
      ["mud", 1, 510],
      ["coins", 0, 490, 3, 18],
      ["rock", 0, 580],
      ["coins", 2, 620, 3, 18],
      ["boost", 2, 680],
      ["coins", 0, 730, 3, 18],
      ["barrier", 1, 800],
      ["coins", 1, 840, 3, 18],
      ["rock", 2, 910],
      ["coins", 0, 950, 3, 18],
      ["barrier", 0, 1020],
      ["coins", 2, 1048, 3, 16],
    ]),
  },
  {
    id: "gulch",
    name: "Gulch",
    blurb: "Two lanes close at once. The open one is the whole plan.",
    length: 1080,
    speed: 32,
    unlockFinishes: 1,
    entities: build("gu", [
      ["coins", 1, 60, 4, 16],
      ["coins", 2, 150, 2, 16],
      ["rock", 0, 190],
      ["barrier", 1, 190],
      ["coins", 0, 230, 2, 16],
      ["rock", 1, 270],
      ["rock", 2, 270],
      ["coins", 1, 310, 2, 16],
      ["barrier", 0, 350],
      ["barrier", 2, 350],
      ["coins", 2, 390, 2, 16],
      ["rock", 0, 430],
      ["rock", 1, 430],
      ["boost", 2, 470],
      ["coins", 0, 500, 2, 16],
      ["barrier", 1, 540],
      ["barrier", 2, 540],
      ["coins", 1, 580, 2, 16],
      ["rock", 0, 620],
      ["rock", 2, 620],
      ["coins", 0, 660, 2, 16],
      ["barrier", 1, 700],
      ["rock", 2, 700],
      ["coins", 2, 740, 2, 16],
      ["rock", 0, 780],
      ["barrier", 1, 780],
      ["boost", 2, 820],
      ["coins", 1, 850, 2, 16],
      ["rock", 0, 890],
      ["rock", 2, 890],
      ["coins", 0, 930, 3, 16],
      ["barrier", 1, 990],
      ["barrier", 2, 990],
    ]),
  },
  {
    id: "veldt-crossing",
    name: "Veldt Crossing",
    blurb: "A long dusk haul across open veldt. Boost pads are plentiful; the rocks are not sorry.",
    length: 1560,
    speed: 34,
    unlockFinishes: 2,
    entities: build("vc", [
      ["coins", 1, 60, 5, 18],
      ["boost", 1, 180],
      ["rock", 0, 230],
      ["coins", 2, 260, 3, 18],
      ["barrier", 2, 330],
      ["coins", 0, 370, 3, 18],
      ["rock", 1, 440],
      ["rock", 2, 452],
      ["boost", 0, 500],
      ["coins", 1, 540, 4, 18],
      ["mud", 1, 620],
      ["coins", 2, 650, 3, 18],
      ["barrier", 0, 720],
      ["rock", 2, 790],
      ["boost", 2, 840],
      ["coins", 0, 880, 4, 18],
      ["rock", 0, 960],
      ["barrier", 1, 960],
      ["coins", 1, 1010, 3, 18],
      ["mud", 2, 1080],
      ["coins", 0, 1120, 3, 18],
      ["boost", 1, 1180],
      ["rock", 1, 1240],
      ["barrier", 2, 1310],
      ["coins", 2, 1350, 4, 18],
      ["rock", 0, 1440],
      ["coins", 1, 1480, 3, 16],
    ]),
  },
  {
    id: "northline-night",
    name: "Northline Night Run",
    blurb: "A city run after dark. Coin lines glow faintly; a light bar makes them pay double.",
    length: 1240,
    speed: 33,
    unlockFinishes: 1,
    unlockGulchFinishes: 1,
    night: true,
    entities: build("nn", [
      ["coins", 1, 50, 5, 14],
      ["rock", 2, 170],
      ["coins", 0, 200, 4, 14],
      ["barrier", 0, 280],
      ["coins", 2, 320, 4, 14],
      ["rock", 0, 400],
      ["rock", 1, 412],
      ["coins", 1, 450, 5, 14],
      ["mud", 1, 540],
      ["barrier", 2, 600],
      ["coins", 2, 640, 4, 14],
      ["boost", 1, 720],
      ["rock", 1, 780],
      ["barrier", 2, 780],
      ["coins", 0, 830, 5, 14],
      ["rock", 0, 930],
      ["coins", 1, 970, 4, 14],
      ["barrier", 1, 1060],
      ["rock", 2, 1120],
      ["coins", 2, 1150, 4, 14],
    ]),
  },
]

export function trackById(id: string): Track | undefined {
  return TRACKS.find((track) => track.id === id)
}
