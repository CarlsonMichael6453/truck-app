import { SFX_RATE, renderMusicLoop, renderSfx, type SfxName } from "./sfxSynth"

/**
 * The Web Audio side of the sound. One shared context, one master gain.
 *
 * Phones keep audio locked until the first tap, so `unlockAudio` has to run
 * inside a tap or key handler before anything is heard. Shell wires that up
 * once for the whole app.
 */

let audio: AudioContext | null = null
let master: GainNode | null = null
let wanted = true
const buffers = new Map<SfxName, AudioBuffer>()

function context(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null
  try {
    if (!audio) {
      audio = new AudioContext()
      master = audio.createGain()
      master.gain.value = 0.7
      master.connect(audio.destination)
    }
    return audio
  } catch {
    audio = null
    master = null
    return null
  }
}

function output(ctx: AudioContext): AudioNode {
  return master ?? ctx.destination
}

/** Call from a tap or key press. Safe to call as often as you like. */
export function unlockAudio() {
  const ctx = context()
  if (!ctx || !wanted) return
  if (ctx.state !== "running") void ctx.resume().catch(() => undefined)
}

/** Silence everything while the tab is hidden; `resumeAudio` brings it back. */
export function suspendAudio() {
  wanted = false
  if (audio && audio.state === "running") void audio.suspend().catch(() => undefined)
}

export function resumeAudio() {
  wanted = true
  if (audio && audio.state !== "running") void audio.resume().catch(() => undefined)
}

function bufferFor(ctx: AudioContext, name: SfxName): AudioBuffer {
  let buffer = buffers.get(name)
  if (!buffer) {
    const samples = renderSfx(name)
    buffer = ctx.createBuffer(1, samples.length, SFX_RATE)
    buffer.getChannelData(0).set(samples)
    buffers.set(name, buffer)
  }
  return buffer
}

/** One short sound by name. `rate` nudges the pitch (1 is as recorded). */
export function playSfx(enabled: boolean, name: SfxName, rate = 1, volume = 1) {
  if (!enabled) return
  const ctx = context()
  if (!ctx) return
  try {
    const source = ctx.createBufferSource()
    source.buffer = bufferFor(ctx, name)
    source.playbackRate.value = rate
    if (volume === 1) {
      source.connect(output(ctx))
    } else {
      const amp = ctx.createGain()
      amp.gain.value = volume
      source.connect(amp)
      amp.connect(output(ctx))
    }
    source.start()
  } catch {
    // A sound that fails to start should never take the game down with it.
  }
}

type EngineNodes = {
  osc: OscillatorNode
  sub: OscillatorNode
  filter: BiquadFilterNode
  amp: GainNode
  enabled: boolean
}

let engine: EngineNodes | null = null

/**
 * A light synthesized engine loop for the trail. `setEngineSpeed` takes a
 * 0..1 fraction of top speed; pitch and filter follow it. The sound setting
 * mutes the loop without tearing it down.
 */
export function startEngine(enabled: boolean) {
  const ctx = context()
  if (!ctx || engine) {
    setEngineEnabled(enabled)
    return
  }
  try {
    const osc = ctx.createOscillator()
    osc.type = "sawtooth"
    osc.frequency.value = 52
    const sub = ctx.createOscillator()
    sub.type = "sine"
    sub.frequency.value = 26
    const filter = ctx.createBiquadFilter()
    filter.type = "lowpass"
    filter.frequency.value = 220
    filter.Q.value = 2
    const amp = ctx.createGain()
    amp.gain.value = 0
    osc.connect(filter)
    sub.connect(filter)
    filter.connect(amp)
    amp.connect(output(ctx))
    osc.start()
    sub.start()
    engine = { osc, sub, filter, amp, enabled }
    setEngineSpeed(0)
    setEngineEnabled(enabled)
  } catch {
    engine = null
  }
}

export function setEngineEnabled(enabled: boolean) {
  if (!engine) return
  engine.enabled = enabled
  const ctx = context()
  if (!ctx) return
  const target = enabled ? 0.09 : 0
  engine.amp.gain.setTargetAtTime(target, ctx.currentTime, 0.12)
}

export function setEngineSpeed(fraction: number) {
  if (!engine) return
  const ctx = context()
  if (!ctx) return
  const f = Math.min(1, Math.max(0, fraction))
  const t = ctx.currentTime
  engine.osc.frequency.setTargetAtTime(52 + f * 68, t, 0.09)
  engine.sub.frequency.setTargetAtTime(26 + f * 34, t, 0.09)
  engine.filter.frequency.setTargetAtTime(220 + f * 620, t, 0.09)
}

export function stopEngine() {
  if (!engine) return
  const ctx = context()
  const nodes = engine
  engine = null
  if (!ctx) return
  try {
    nodes.amp.gain.setTargetAtTime(0, ctx.currentTime, 0.06)
    const stopAt = ctx.currentTime + 0.3
    nodes.osc.stop(stopAt)
    nodes.sub.stop(stopAt)
  } catch {
    // Already stopped.
  }
}

type MusicNodes = { source: AudioBufferSourceNode; amp: GainNode }

let music: MusicNodes | null = null
let musicBuffer: AudioBuffer | null = null
const MUSIC_LEVEL = 0.5

/** Start the trail loop. `enabled` false keeps it running but silent. */
export function startMusic(enabled: boolean) {
  const ctx = context()
  if (!ctx) return
  if (music) {
    setMusicEnabled(enabled)
    return
  }
  try {
    if (!musicBuffer) {
      const samples = renderMusicLoop()
      musicBuffer = ctx.createBuffer(1, samples.length, SFX_RATE)
      musicBuffer.getChannelData(0).set(samples)
    }
    const source = ctx.createBufferSource()
    source.buffer = musicBuffer
    source.loop = true
    const amp = ctx.createGain()
    amp.gain.value = 0
    source.connect(amp)
    amp.connect(output(ctx))
    source.start()
    music = { source, amp }
    setMusicEnabled(enabled)
  } catch {
    music = null
  }
}

export function setMusicEnabled(enabled: boolean) {
  if (!music) return
  const ctx = context()
  if (!ctx) return
  music.amp.gain.setTargetAtTime(enabled ? MUSIC_LEVEL : 0, ctx.currentTime, 0.15)
}

export function stopMusic() {
  if (!music) return
  const ctx = context()
  const nodes = music
  music = null
  if (!ctx) return
  try {
    nodes.amp.gain.setTargetAtTime(0, ctx.currentTime, 0.08)
    nodes.source.stop(ctx.currentTime + 0.4)
  } catch {
    // Already stopped.
  }
}
