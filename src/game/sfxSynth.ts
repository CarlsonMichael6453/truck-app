/**
 * Small synthesized sounds, rendered once in code so the build ships no audio
 * files. The recipes mirror the Godot build's sound table (godot-game/scripts/
 * sfx.gd) so the web garage and the game sound like the same product.
 *
 * Everything here is pure: a name in, mono samples out. The Web Audio side
 * lives in sfx.ts.
 */

export const SFX_RATE = 22050

export const SFX_NAMES = [
  "coin",
  "hit",
  "crash",
  "boost",
  "mud",
  "lane",
  "finish",
  "tick",
  "go",
  "tap",
  "purchase",
  "equip",
  "guard",
  "clear",
] as const

export type SfxName = (typeof SFX_NAMES)[number]

type Wave = "square" | "triangle"

/** A small seeded generator so every render of a sound is identical. */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1
  }
}

function lerp(a: number, b: number, k: number) {
  return a + (b - a) * k
}

function tone(notes: number[], length: number, gain: number, wave: Wave): Float32Array {
  const frames = Math.floor(length * SFX_RATE)
  const samples = new Float32Array(frames)
  const per = Math.max(1, Math.floor(frames / notes.length))
  let phase = 0
  for (let i = 0; i < frames; i += 1) {
    const freq = notes[Math.min(Math.floor(i / per), notes.length - 1)] ?? 440
    phase = (phase + freq / SFX_RATE) % 1
    const v = wave === "square" ? (phase < 0.5 ? 0.6 : -0.6) : 4 * Math.abs(phase - 0.5) - 1
    const local = (i % per) / per
    const env = Math.min(1, local * 40) * Math.pow(1 - local, 1.6)
    samples[i] = v * env * gain
  }
  return samples
}

function thud(length = 0.24): Float32Array {
  const frames = Math.floor(length * SFX_RATE)
  const samples = new Float32Array(frames)
  const rand = seeded(7)
  let phase = 0
  let low = 0
  for (let i = 0; i < frames; i += 1) {
    const t = i / SFX_RATE
    const freq = lerp(140, 42, Math.min(1, t / length))
    phase = (phase + freq / SFX_RATE) % 1
    low = lerp(low, rand(), 0.18)
    const env = Math.pow(1 - i / frames, 2.2)
    samples[i] = (Math.sin(phase * Math.PI * 2) * 0.75 + low * 0.55) * env * 0.55
  }
  return samples
}

function sweep(fromHz: number, toHz: number, length: number, gain: number): Float32Array {
  const frames = Math.floor(length * SFX_RATE)
  const samples = new Float32Array(frames)
  let phase = 0
  for (let i = 0; i < frames; i += 1) {
    const k = i / frames
    phase = (phase + lerp(fromHz, toHz, k) / SFX_RATE) % 1
    const env = Math.min(1, k * 30) * Math.pow(1 - k, 1.2)
    samples[i] = (2 * phase - 1) * env * gain
  }
  return samples
}

function noise(length: number, gain: number, cutoff: number): Float32Array {
  const frames = Math.floor(length * SFX_RATE)
  const samples = new Float32Array(frames)
  const rand = seeded(11)
  const a = Math.min(1, Math.max(0.01, (cutoff / SFX_RATE) * Math.PI * 2))
  let y = 0
  for (let i = 0; i < frames; i += 1) {
    const k = i / frames
    y = lerp(y, rand(), a)
    samples[i] = y * Math.sin(k * Math.PI) * gain * 3
  }
  return samples
}

const RECIPES: Record<SfxName, () => Float32Array> = {
  coin: () => tone([1318.5, 1760], 0.11, 0.32, "square"),
  hit: () => thud(),
  crash: () => thud(0.5),
  boost: () => sweep(320, 1250, 0.32, 0.3),
  mud: () => sweep(260, 90, 0.28, 0.32),
  lane: () => noise(0.09, 0.12, 2400),
  finish: () => tone([523.3, 659.3, 784, 1046.5], 0.5, 0.3, "triangle"),
  tick: () => tone([660], 0.12, 0.28, "triangle"),
  go: () => tone([990], 0.28, 0.3, "triangle"),
  tap: () => tone([880], 0.045, 0.18, "triangle"),
  purchase: () => tone([523.3, 659.3, 784], 0.28, 0.28, "triangle"),
  equip: () => tone([420, 680], 0.09, 0.22, "square"),
  // The two kit sounds only the web trail has: a bumper eating a hit, and a
  // lift clearing a rock.
  guard: () => tone([196, 294], 0.14, 0.3, "square"),
  clear: () => tone([440, 660], 0.1, 0.22, "triangle"),
}

const rendered = new Map<SfxName, Float32Array>()

/** Mono samples at SFX_RATE, each in -1..1. Rendered once, then cached. */
export function renderSfx(name: SfxName): Float32Array {
  let samples = rendered.get(name)
  if (!samples) {
    samples = RECIPES[name]()
    rendered.set(name, samples)
  }
  return samples
}

// ---------------------------------------------------------------------------
// Trail music: a short loop built from the same kind of parts, so the trail
// has a beat without shipping an audio file. Swap it for a real track later.
// ---------------------------------------------------------------------------

export const MUSIC_BPM = 112
const MUSIC_BARS = 8
const STEPS_PER_BAR = 8

const E2 = 82.41
const G2 = 98
const A2 = 110
const B2 = 123.47
const D3 = 146.83
const E3 = 164.81

/** One bass note per eighth, eight bars. 0 is a rest. */
const BASS: number[][] = [
  [E2, E2, 0, E2, G2, E2, 0, D3],
  [E2, E2, 0, E2, G2, A2, 0, G2],
  [E2, E2, 0, E2, G2, E2, 0, D3],
  [E2, E2, 0, G2, A2, B2, 0, D3],
  [A2, A2, 0, A2, E3, A2, 0, G2],
  [A2, A2, 0, A2, E3, D3, 0, B2],
  [E2, E2, 0, E2, G2, E2, 0, D3],
  [B2, B2, 0, B2, D3, B2, A2, G2],
]

/** A sparse pluck on top, same grid. */
const LEAD: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 329.63, 392],
  [493.88, 0, 0, 392, 0, 0, 329.63, 0],
  [0, 0, 293.66, 0, 329.63, 0, 0, 0],
  [440, 0, 0, 392, 0, 0, 329.63, 0],
  [0, 0, 293.66, 0, 329.63, 0, 392, 0],
  [493.88, 0, 0, 392, 0, 0, 329.63, 0],
  [293.66, 0, 0, 0, 246.94, 0, 0, 0],
]

let musicLoop: Float32Array | null = null

/** Seconds in one pass of the loop. */
export function musicLoopSeconds(): number {
  return (MUSIC_BARS * 4 * 60) / MUSIC_BPM
}

/** The whole loop as mono samples at SFX_RATE. Whole bars, so it loops cleanly. */
export function renderMusicLoop(): Float32Array {
  if (musicLoop) return musicLoop
  const stepFrames = Math.round(((60 / MUSIC_BPM) * SFX_RATE) / 2)
  const frames = stepFrames * STEPS_PER_BAR * MUSIC_BARS
  const out = new Float32Array(frames)
  const rand = seeded(23)

  const addBass = (start: number, freq: number) => {
    const length = Math.floor(stepFrames * 0.92)
    let phase = 0
    let low = 0
    for (let i = 0; i < length; i += 1) {
      phase = (phase + freq / SFX_RATE) % 1
      const raw = (2 * phase - 1) * 0.6 + (phase < 0.5 ? 0.4 : -0.4)
      low = lerp(low, raw, 0.16)
      const k = i / length
      const env = Math.min(1, k * 60) * Math.pow(1 - k, 0.9)
      const at = (start + i) % frames
      out[at] = (out[at] ?? 0) + low * env * 0.3
    }
  }

  const addPluck = (start: number, freq: number) => {
    const length = Math.floor(stepFrames * 2.4)
    let phase = 0
    for (let i = 0; i < length; i += 1) {
      phase = (phase + freq / SFX_RATE) % 1
      const k = i / length
      const env = Math.min(1, k * 200) * Math.pow(1 - k, 3.2)
      const at = (start + i) % frames
      out[at] = (out[at] ?? 0) + (4 * Math.abs(phase - 0.5) - 1) * env * 0.11
    }
  }

  const addKick = (start: number) => {
    const length = Math.floor(SFX_RATE * 0.2)
    let phase = 0
    for (let i = 0; i < length; i += 1) {
      const k = i / length
      phase = (phase + lerp(150, 44, Math.min(1, k * 2.4)) / SFX_RATE) % 1
      const at = (start + i) % frames
      out[at] = (out[at] ?? 0) + Math.sin(phase * Math.PI * 2) * Math.pow(1 - k, 2.4) * 0.46
    }
  }

  const addSnare = (start: number) => {
    const length = Math.floor(SFX_RATE * 0.14)
    let y = 0
    let phase = 0
    for (let i = 0; i < length; i += 1) {
      const k = i / length
      y = lerp(y, rand(), 0.55)
      phase = (phase + 190 / SFX_RATE) % 1
      const at = (start + i) % frames
      out[at] = (out[at] ?? 0) + (y * 0.8 + Math.sin(phase * Math.PI * 2) * 0.25) * Math.pow(1 - k, 2.6) * 0.3
    }
  }

  const addHat = (start: number, loud: boolean) => {
    const length = Math.floor(SFX_RATE * 0.035)
    let prev = 0
    for (let i = 0; i < length; i += 1) {
      const k = i / length
      const n = rand()
      const high = n - prev
      prev = n
      const at = (start + i) % frames
      out[at] = (out[at] ?? 0) + high * Math.pow(1 - k, 2) * (loud ? 0.07 : 0.04)
    }
  }

  for (let bar = 0; bar < MUSIC_BARS; bar += 1) {
    for (let step = 0; step < STEPS_PER_BAR; step += 1) {
      const start = (bar * STEPS_PER_BAR + step) * stepFrames
      const bass = BASS[bar]?.[step] ?? 0
      if (bass > 0) addBass(start, bass)
      const lead = LEAD[bar]?.[step] ?? 0
      if (lead > 0) addPluck(start, lead)
      if (step === 0 || step === 4 || (step === 3 && bar % 2 === 1)) addKick(start)
      if (step === 2 || step === 6) addSnare(start)
      addHat(start, step % 2 === 1)
    }
  }

  // A soft limit keeps the stacked parts inside -1..1 without hard clipping.
  for (let i = 0; i < frames; i += 1) out[i] = Math.tanh((out[i] ?? 0) * 1.25) * 0.8
  musicLoop = out
  return out
}

/** A 16-bit mono WAV of any rendered sound, for tooling and the trailer. */
export function toWav(samples: Float32Array, rate = SFX_RATE): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i))
  }
  text(0, "RIFF")
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, "WAVE")
  text(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, "data")
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.max(-1, Math.min(1, samples[i] ?? 0))
    view.setInt16(44 + i * 2, Math.round(v * 32767), true)
  }
  return bytes
}
