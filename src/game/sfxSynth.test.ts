import { describe, expect, it } from "vitest"
import { SFX_NAMES, SFX_RATE, musicLoopSeconds, renderMusicLoop, renderSfx, toWav } from "./sfxSynth"

function peak(samples: Float32Array): number {
  let top = 0
  for (const v of samples) top = Math.max(top, Math.abs(v))
  return top
}

describe("synthesized sound", () => {
  it("renders every named sound as audible samples that never clip", () => {
    for (const name of SFX_NAMES) {
      const samples = renderSfx(name)
      expect(samples.length).toBeGreaterThan(SFX_RATE * 0.03)
      expect(samples.length).toBeLessThan(SFX_RATE * 0.8)
      expect(samples.every((v) => Number.isFinite(v))).toBe(true)
      expect(peak(samples)).toBeGreaterThan(0.04)
      expect(peak(samples)).toBeLessThanOrEqual(1)
    }
  })

  it("renders the same samples every time", () => {
    const first = Array.from(renderSfx("hit"))
    const again = Array.from(renderSfx("hit"))
    expect(again).toEqual(first)
    expect(renderSfx("lane")).toBe(renderSfx("lane"))
  })

  it("ends each sound near silence so nothing clicks", () => {
    for (const name of SFX_NAMES) {
      const samples = renderSfx(name)
      const last = Math.abs(samples[samples.length - 1] ?? 0)
      expect(last).toBeLessThan(0.02)
    }
  })

  it("builds a trail loop that is whole bars long and stays inside the limits", () => {
    const loop = renderMusicLoop()
    expect(loop.length / SFX_RATE).toBeCloseTo(musicLoopSeconds(), 1)
    expect(loop.every((v) => Number.isFinite(v))).toBe(true)
    expect(peak(loop)).toBeGreaterThan(0.2)
    expect(peak(loop)).toBeLessThanOrEqual(0.8)
  })

  it("writes a 16-bit mono WAV with a correct header", () => {
    const samples = renderSfx("coin")
    const wav = toWav(samples)
    const view = new DataView(wav.buffer)
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF")
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe("WAVE")
    expect(view.getUint32(24, true)).toBe(SFX_RATE)
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(40, true)).toBe(samples.length * 2)
    expect(wav.length).toBe(44 + samples.length * 2)
  })
})
