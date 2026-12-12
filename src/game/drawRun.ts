import type { Track } from "../content/types"
import { shadeHex } from "../lib/color"
import type { RunState } from "./runner"

export type RunLook = {
  paint: string
  accent: string
  lift: number
  tireScale: number
  light: "pods" | "bar" | "dual"
  spoiler: "none" | "lip" | "wing"
  stripe: boolean
}

export type Dust = { x: number; y: number; life: number; size: number }

/**
 * How far behind the truck the camera sits, in meters. A small number makes
 * everything ahead shrink to a few pixels until the last quarter second; this
 * one keeps a rock readable about two seconds out at trail speed.
 */
const CAMERA_BACK = 18
/** Where the horizon sits, as a share of the screen height. */
const HORIZON = 0.34
/** Draw the road and what's on it this far ahead, in meters. */
const VIEW_AHEAD = 420
const ENTITY_AHEAD = 150
/** The road keeps going under and behind the truck to the bottom edge. */
const VIEW_BEHIND = -CAMERA_BACK * 0.42
const STRIPE = 6

function project(width: number, height: number, ahead: number, lateral: number) {
  const z = Math.max(0.5, ahead + CAMERA_BACK)
  const scale = CAMERA_BACK / z
  const horizon = height * HORIZON
  const playerY = height * 0.78
  return {
    x: width * 0.5 + lateral * width * 0.3 * scale,
    y: horizon + (playerY - horizon) * scale,
    s: scale,
  }
}

export function drawRun(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: RunState,
  track: Track,
  look: RunLook,
  time: number,
  dust: Dust[],
) {
  const night = Boolean(track.night)
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  if (night) {
    sky.addColorStop(0, "#05070f")
    sky.addColorStop(HORIZON, "#101a30")
    sky.addColorStop(HORIZON + 0.2, "#1d2c47")
    sky.addColorStop(1, "#0c1220")
  } else {
    sky.addColorStop(0, "#24160f")
    sky.addColorStop(HORIZON - 0.06, "#c45a32")
    sky.addColorStop(HORIZON + 0.14, "#f0b15a")
    sky.addColorStop(1, "#6a4632")
  }
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)

  if (night) {
    for (let i = 0; i < 46; i += 1) {
      // Two unrelated fractions per star, so they scatter instead of lining up.
      const sx = (i * 0.61803398875) % 1
      const sy = ((i * 0.75487766625 + 0.31) % 1) * (HORIZON - 0.04)
      ctx.fillStyle = `rgba(230,238,255,${0.35 + ((i * 7) % 10) / 18})`
      const size = i % 5 === 0 ? 2.4 : 1.6
      ctx.fillRect(sx * width, sy * height, size, size)
    }
    const moon = ctx.createRadialGradient(width * 0.74, height * 0.13, 6, width * 0.74, height * 0.13, width * 0.16)
    moon.addColorStop(0, "rgba(226,236,255,0.95)")
    moon.addColorStop(0.25, "rgba(190,208,245,0.5)")
    moon.addColorStop(1, "rgba(160,180,230,0)")
    ctx.fillStyle = moon
    ctx.beginPath()
    ctx.arc(width * 0.74, height * 0.13, width * 0.16, 0, Math.PI * 2)
    ctx.fill()
  } else {
    const sun = ctx.createRadialGradient(width * 0.72, height * HORIZON, 8, width * 0.72, height * HORIZON, width * 0.34)
    sun.addColorStop(0, "rgba(255,236,200,0.95)")
    sun.addColorStop(1, "rgba(255,170,80,0)")
    ctx.fillStyle = sun
    ctx.beginPath()
    ctx.arc(width * 0.72, height * HORIZON, width * 0.34, 0, Math.PI * 2)
    ctx.fill()
  }

  drawMesa(ctx, width, height, state.z * 0.15, night ? "#0d1626" : "#31425c", HORIZON - 0.07)
  drawMesa(ctx, width, height, state.z * 0.28, night ? "#131f33" : "#6a4034", HORIZON - 0.02)

  const horizon = height * HORIZON
  const ground = ctx.createLinearGradient(0, horizon, 0, height)
  if (night) {
    ground.addColorStop(0, "#182236")
    ground.addColorStop(1, "#0a0f1a")
  } else {
    ground.addColorStop(0, "#c98a4e")
    ground.addColorStop(1, "#6a4632")
  }
  ctx.fillStyle = ground
  ctx.fillRect(0, horizon, width, height - horizon)

  const firstStripe = Math.floor((state.z + VIEW_BEHIND) / STRIPE)
  const lastStripe = Math.floor((state.z + VIEW_AHEAD) / STRIPE)
  const shoulder = night ? "#141a26" : "#8a6244"
  for (let k = lastStripe; k >= firstStripe; k -= 1) {
    const a0 = Math.max(VIEW_BEHIND, k * STRIPE - state.z)
    const a1 = Math.min(VIEW_AHEAD, (k + 1) * STRIPE - state.z)
    if (a1 <= a0) continue
    const stripe = k % 2 === 0
    const road = night ? (stripe ? "#232a36" : "#2b333f") : stripe ? "#3a342f" : "#463e38"
    roadQuad(ctx, width, height, a0, a1, -3.4, -1.62, shoulder)
    roadQuad(ctx, width, height, a0, a1, 1.62, 3.4, shoulder)
    roadQuad(ctx, width, height, a0, a1, -1.7, 1.7, road)
    if (stripe && a1 < 220) {
      // Lane dashes, one per stripe, so the three lanes read at a glance.
      const dashEnd = Math.min(a1, a0 + STRIPE * 0.55)
      const line = night ? "rgba(214,226,255,0.34)" : "rgba(243,239,230,0.4)"
      roadQuad(ctx, width, height, a0, dashEnd, -0.53, -0.47, line)
      roadQuad(ctx, width, height, a0, dashEnd, 0.47, 0.53, line)
    }
  }

  const toFinish = track.length - state.z
  if (toFinish > VIEW_BEHIND && toFinish < VIEW_AHEAD) drawFinishLine(ctx, width, height, toFinish)

  const unit = Math.min(width, 520) / 390
  const entities = track.entities
    .map((entity) => ({ entity, ahead: entity.z - state.z }))
    .filter((item) => item.ahead > -2.5 && item.ahead < ENTITY_AHEAD)
    .sort((a, b) => b.ahead - a.ahead)
  for (const item of entities) {
    if (state.resolved[item.entity.id] && item.entity.kind === "coin") continue
    const p = project(width, height, item.ahead, item.entity.lane - 1)
    // Fade in at the far edge instead of popping.
    ctx.globalAlpha = Math.min(1, Math.max(0, (ENTITY_AHEAD - item.ahead) / 30))
    drawEntity(ctx, item.entity.kind, p.x, p.y, p.s * unit, time, night)
  }
  ctx.globalAlpha = 1

  if (night && (look.light === "bar" || look.light === "dual")) {
    const pool = project(width, height, 7, state.lanePos - 1)
    const glow = ctx.createRadialGradient(pool.x, pool.y, 4, pool.x, pool.y, width * 0.3)
    glow.addColorStop(0, "rgba(214,230,255,0.28)")
    glow.addColorStop(1, "rgba(214,230,255,0)")
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(pool.x, pool.y, width * 0.3, 0, Math.PI * 2)
    ctx.fill()
  }

  const player = project(width, height, 0.35, state.lanePos - 1)
  if (state.boost > 0) {
    ctx.strokeStyle = "rgba(182,227,138,0.55)"
    ctx.lineWidth = 2 * unit
    for (let i = 0; i < 6; i += 1) {
      const lx = player.x + (((i * 37) % 100) - 50) * unit * 1.5
      const ly = player.y + 16 * unit + ((time * 520 + i * 41) % 60) * unit
      ctx.beginPath()
      ctx.moveTo(lx, ly)
      ctx.lineTo(lx, ly + 16 * unit)
      ctx.stroke()
    }
  }
  // Blink while a hit is being shrugged off, so the free pass is visible.
  const blink = state.invuln > 0 && Math.floor(time * 14) % 2 === 0
  ctx.globalAlpha = blink ? 0.45 : 1
  drawTruck(ctx, player.x, player.y + 10 * unit, unit, look, state.z)
  ctx.globalAlpha = 1
  if (dust.length < 40 && Math.random() < 0.8) {
    dust.push({ x: player.x + (Math.random() - 0.5) * 20, y: player.y + 8, life: 0.6, size: 4 + Math.random() * 6 })
  }
  for (let i = dust.length - 1; i >= 0; i -= 1) {
    const mote = dust[i]!
    mote.life -= 0.016
    mote.y -= 0.4
    mote.x += Math.sin(time + i) * 0.3
    if (mote.life <= 0) dust.splice(i, 1)
    else {
      ctx.fillStyle = state.mud > 0 ? `rgba(92,66,44,${mote.life})` : `rgba(214,176,120,${mote.life})`
      ctx.beginPath()
      ctx.arc(mote.x, mote.y, mote.size * mote.life, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // A short red wash right after an impact.
  const flash = Math.max(0, (state.invuln - 0.6) / 0.25)
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,70,60,${Math.min(0.32, flash * 0.32)})`
    ctx.fillRect(0, 0, width, height)
  }
}

/** Flat-topped mesas, each its own shape, so the ridge can never fold over itself. */
function drawMesa(ctx: CanvasRenderingContext2D, width: number, height: number, shift: number, color: string, y: number) {
  ctx.fillStyle = color
  const base = height * y
  ctx.fillRect(0, base, width, height * (HORIZON + 0.02) - base)
  const count = 7
  const span = width + 260
  for (let i = 0; i < count; i += 1) {
    const top = base - height * (0.03 + ((i * 37) % 5) * 0.012)
    const w = 96 + ((i * 53) % 72)
    const x = (((((i * span) / count - shift) % span) + span) % span) - 210
    ctx.beginPath()
    ctx.moveTo(x - 16, base + 1)
    ctx.lineTo(x + 8, top)
    ctx.lineTo(x + w - 8, top)
    ctx.lineTo(x + w + 16, base + 1)
    ctx.closePath()
    ctx.fill()
  }
}

function drawFinishLine(ctx: CanvasRenderingContext2D, width: number, height: number, ahead: number) {
  const squares = 10
  for (let row = 0; row < 2; row += 1) {
    const a0 = ahead + row * 1.4
    const a1 = a0 + 1.4
    if (a0 + CAMERA_BACK < 1) continue
    for (let i = 0; i < squares; i += 1) {
      const lat0 = -1.7 + (3.4 * i) / squares
      const lat1 = -1.7 + (3.4 * (i + 1)) / squares
      roadQuad(ctx, width, height, a0, a1, lat0, lat1, (i + row) % 2 === 0 ? "#f3efe6" : "#14181f")
    }
  }
}

function roadQuad(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  a0: number,
  a1: number,
  lat0: number,
  lat1: number,
  color: string,
) {
  const p0 = project(width, height, a0, lat0)
  const p1 = project(width, height, a0, lat1)
  const p2 = project(width, height, a1, lat1)
  const p3 = project(width, height, a1, lat0)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(p0.x, p0.y)
  ctx.lineTo(p1.x, p1.y)
  ctx.lineTo(p2.x, p2.y)
  ctx.lineTo(p3.x, p3.y)
  ctx.fill()
}

function drawEntity(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, time: number, night = false) {
  if (kind === "coin") {
    const cy = y - 24 * s
    const r = 15 * s
    // The coin turns, so a line of them shimmers instead of sitting flat.
    const turn = 0.45 + 0.55 * Math.abs(Math.cos(time * 4 + x * 0.01))
    if (night) {
      const halo = ctx.createRadialGradient(x, cy, 1, x, cy, r * 2.4)
      halo.addColorStop(0, "rgba(242,197,110,0.55)")
      halo.addColorStop(1, "rgba(242,197,110,0)")
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(x, cy, r * 2.4, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = "rgba(0,0,0,0.22)"
    ctx.beginPath()
    ctx.ellipse(x, y, r * 0.8, r * 0.22, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = "#f2c56e"
    ctx.beginPath()
    ctx.ellipse(x, cy, r * turn, r, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = "#8a5a18"
    ctx.lineWidth = Math.max(1, 2.5 * s)
    ctx.stroke()
    ctx.fillStyle = "#fff1c9"
    ctx.beginPath()
    ctx.ellipse(x - r * 0.25 * turn, cy - r * 0.3, r * 0.22 * turn, r * 0.3, 0, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  if (kind === "mud") {
    ctx.fillStyle = "rgba(48,34,22,0.92)"
    ctx.beginPath()
    ctx.ellipse(x, y, 48 * s, 15 * s, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = "rgba(96,70,46,0.9)"
    ctx.beginPath()
    ctx.ellipse(x - 8 * s, y - 2 * s, 26 * s, 7 * s, 0, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  if (kind === "boost") {
    ctx.fillStyle = "rgba(182,227,138,0.2)"
    ctx.beginPath()
    ctx.ellipse(x, y - 6 * s, 44 * s, 14 * s, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = "#b6e38a"
    ctx.lineWidth = Math.max(1.5, 6 * s)
    ctx.lineJoin = "round"
    ctx.lineCap = "round"
    for (let i = 0; i < 2; i += 1) {
      const lift = i * 16 * s + ((time * 3) % 1) * 4 * s
      ctx.beginPath()
      ctx.moveTo(x - 24 * s, y + 2 * s - lift)
      ctx.lineTo(x, y - 20 * s - lift)
      ctx.lineTo(x + 24 * s, y + 2 * s - lift)
      ctx.stroke()
    }
    return
  }
  ctx.fillStyle = "rgba(0,0,0,0.3)"
  ctx.beginPath()
  ctx.ellipse(x, y + 2 * s, 40 * s, 9 * s, 0, 0, Math.PI * 2)
  ctx.fill()
  if (kind === "barrier") {
    const w = 68 * s
    const h = 46 * s
    ctx.fillStyle = "#2a2622"
    ctx.fillRect(x - w * 0.42, y - 8 * s, 6 * s, 9 * s)
    ctx.fillRect(x + w * 0.42 - 6 * s, y - 8 * s, 6 * s, 9 * s)
    ctx.save()
    round(ctx, x - w / 2, y - h - 6 * s, w, h, 5 * s)
    ctx.fillStyle = "#f0c648"
    ctx.fill()
    ctx.clip()
    ctx.fillStyle = "#1c1a16"
    for (let i = -1; i < 5; i += 1) {
      const sx = x - w / 2 + i * w * 0.26
      ctx.beginPath()
      ctx.moveTo(sx, y - 6 * s)
      ctx.lineTo(sx + w * 0.13, y - 6 * s)
      ctx.lineTo(sx + w * 0.13 + h * 0.6, y - h - 6 * s)
      ctx.lineTo(sx + h * 0.6, y - h - 6 * s)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
    ctx.strokeStyle = night ? "rgba(255,226,140,0.9)" : "rgba(28,26,22,0.8)"
    ctx.lineWidth = Math.max(1, 2 * s)
    round(ctx, x - w / 2, y - h - 6 * s, w, h, 5 * s)
    ctx.stroke()
    return
  }
  // Rock
  ctx.fillStyle = night ? "#6b6f7a" : "#6a5c50"
  ctx.beginPath()
  ctx.moveTo(x - 34 * s, y)
  ctx.lineTo(x - 22 * s, y - 34 * s)
  ctx.lineTo(x + 6 * s, y - 50 * s)
  ctx.lineTo(x + 30 * s, y - 30 * s)
  ctx.lineTo(x + 36 * s, y)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = night ? "#8d93a1" : "#8d7c6c"
  ctx.beginPath()
  ctx.moveTo(x - 22 * s, y - 34 * s)
  ctx.lineTo(x + 6 * s, y - 50 * s)
  ctx.lineTo(x + 2 * s, y - 22 * s)
  ctx.lineTo(x - 14 * s, y - 14 * s)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = "rgba(20,16,12,0.55)"
  ctx.lineWidth = Math.max(1, 2 * s)
  ctx.beginPath()
  ctx.moveTo(x - 34 * s, y)
  ctx.lineTo(x - 22 * s, y - 34 * s)
  ctx.lineTo(x + 6 * s, y - 50 * s)
  ctx.lineTo(x + 30 * s, y - 30 * s)
  ctx.lineTo(x + 36 * s, y)
  ctx.stroke()
}

function drawTruck(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, look: RunLook, spin: number) {
  const wheelR = 16 * s * look.tireScale
  const lift = look.lift * 34 * s
  const bodyW = 86 * s
  const bodyH = 30 * s
  const bodyBottom = y - lift
  const bodyTop = bodyBottom - bodyH
  ctx.fillStyle = "rgba(0,0,0,0.28)"
  ctx.beginPath()
  ctx.ellipse(x, y + 6 * s, bodyW * 0.42, 7 * s, 0, 0, Math.PI * 2)
  ctx.fill()
  for (const side of [-1, 1]) {
    const wx = x + side * bodyW * 0.3
    const wy = y - wheelR * 0.15
    ctx.fillStyle = "#141414"
    ctx.beginPath()
    ctx.arc(wx, wy, wheelR, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = "#d5dde6"
    ctx.lineWidth = 2 * s
    ctx.beginPath()
    ctx.moveTo(wx, wy)
    ctx.lineTo(wx + Math.cos(spin) * wheelR * 0.45, wy + Math.sin(spin) * wheelR * 0.45)
    ctx.stroke()
  }
  ctx.fillStyle = look.paint
  round(ctx, x - bodyW / 2, bodyTop, bodyW, bodyH, 7 * s)
  ctx.fill()
  const cabW = bodyW * 0.7
  const cabH = 24 * s
  ctx.fillStyle = shadeHex(look.paint, 18)
  round(ctx, x - cabW / 2, bodyTop - cabH + 4 * s, cabW, cabH, 6 * s)
  ctx.fill()
  ctx.fillStyle = "rgba(180,205,220,0.55)"
  round(ctx, x - cabW * 0.28, bodyTop - cabH + 8 * s, cabW * 0.56, cabH * 0.38, 3 * s)
  ctx.fill()
  ctx.fillStyle = "#ff3b3b"
  round(ctx, x - bodyW / 2 + 4 * s, bodyTop + bodyH * 0.38, 8 * s, 9 * s, 2)
  ctx.fill()
  round(ctx, x + bodyW / 2 - 12 * s, bodyTop + bodyH * 0.38, 8 * s, 9 * s, 2)
  ctx.fill()
  ctx.fillStyle = "#1c1e22"
  round(ctx, x - bodyW / 2 - 3 * s, bodyBottom - 7 * s, bodyW + 6 * s, 8 * s, 3)
  ctx.fill()
  if (look.light === "bar" || look.light === "dual") {
    ctx.fillStyle = "#f4f7ff"
    round(ctx, x - cabW * 0.36, bodyTop - cabH - 4 * s, cabW * 0.72, 4 * s, 2)
    ctx.fill()
  }
  if (look.spoiler === "wing") {
    ctx.fillStyle = "#141414"
    ctx.fillRect(x - bodyW * 0.38, bodyTop - cabH - 12 * s, bodyW * 0.76, 3 * s)
  }
  if (look.stripe) {
    ctx.fillStyle = look.accent
    ctx.fillRect(x - 2.5 * s, bodyTop + 4 * s, 5 * s, bodyH - 8 * s)
  }
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}
