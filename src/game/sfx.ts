let audio: AudioContext | null = null

function context(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null
  try {
    audio ??= new AudioContext()
    return audio
  } catch {
    audio = null
    return null
  }
}

export function playTone(enabled: boolean, frequency: number, duration = 0.07, gain = 0.035) {
  if (!enabled || typeof AudioContext === "undefined") return
  try {
    audio ??= new AudioContext()
    const osc = audio.createOscillator()
    const amp = audio.createGain()
    osc.type = "triangle"
    osc.frequency.value = frequency
    amp.gain.value = gain
    amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration)
    osc.connect(amp)
    amp.connect(audio.destination)
    osc.start()
    osc.stop(audio.currentTime + duration)
  } catch {
    audio = null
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
    amp.connect(ctx.destination)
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
  const target = enabled ? 0.05 : 0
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
