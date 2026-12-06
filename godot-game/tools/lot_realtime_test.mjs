// Two real Supabase Realtime clients. Joins a channel, checks presence and a
// position broadcast, then leaves. No database writes.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const config = JSON.parse(fs.readFileSync(path.join(here, "../config/realtime.json"), "utf8"))
const outPath = process.env.LOT_TEST_OUT || "/opt/cursor/artifacts/lot-realtime-test.json"
const channel = process.env.LOT_TEST_CHANNEL || "truck-lot-qa"
const topic = `realtime:${channel}`
const key = config.anon_key || config.publishable_key
const url = `${config.url.replace("https://", "wss://").replace("http://", "ws://")}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=1.0.0`

const result = {
  project: config.url,
  channel,
  started: new Date().toISOString(),
  clients: 2,
  presence: false,
  position: false,
  left: false,
  errors: [],
  notes: [],
}

function connect(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    const timer = setTimeout(() => {
      ws.close()
      reject(new Error(`${name} connect timeout`))
    }, 12000)
    ws.addEventListener("open", () => {
      clearTimeout(timer)
      resolve(ws)
    })
    ws.addEventListener("error", () => {
      clearTimeout(timer)
      reject(new Error(`${name} socket error`))
    })
  })
}

function send(ws, topicName, event, payload, ref) {
  ws.send(JSON.stringify({ topic: topicName, event, payload, ref: String(ref) }))
}

function listen(ws, onMsg) {
  ws.addEventListener("message", (ev) => {
    let data = ev.data
    if (typeof data !== "string")
      data = new TextDecoder().decode(data)
    try {
      onMsg(JSON.parse(data))
    } catch (err) {
      result.errors.push(String(err))
    }
  })
}

function waitFor(pred, ms, label) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (pred()) {
        clearInterval(timer)
        resolve()
      } else if (Date.now() - start > ms) {
        clearInterval(timer)
        reject(new Error(`timeout: ${label}`))
      }
    }, 40)
  })
}

const inbox = { a: [], b: [] }

try {
  const a = await connect("A")
  const b = await connect("B")
  listen(a, (msg) => inbox.a.push(msg))
  listen(b, (msg) => inbox.b.push(msg))
  let ref = 1
  const beat = setInterval(() => {
    send(a, "phoenix", "heartbeat", {}, ref++)
    send(b, "phoenix", "heartbeat", {}, ref++)
  }, 8000)

  const join = (tokenKey) => ({
    config: {
      broadcast: { ack: false, self: false },
      presence: { key: tokenKey },
      private: false,
    },
    access_token: key,
  })
  send(a, topic, "phx_join", join("qa-a"), ref++)
  send(b, topic, "phx_join", join("qa-b"), ref++)
  await waitFor(() => inbox.a.some((m) => m.event === "phx_reply" && m.payload?.status === "ok") && inbox.b.some((m) => m.event === "phx_reply" && m.payload?.status === "ok"), 8000, "join reply")

  send(a, topic, "presence", { type: "presence", event: "track", payload: { n: "Mesa Wren", b: "ridgehaul-summit" } }, ref++)
  send(b, topic, "presence", { type: "presence", event: "track", payload: { n: "Dune Scout", b: "ashfall-cairn" } }, ref++)

  const sees = (box, id) => box.some((m) => {
    if (m.event !== "presence_state" && m.event !== "presence_diff")
      return false
    const blob = JSON.stringify(m.payload || {})
    return blob.includes(id)
  })
  await waitFor(() => sees(inbox.b, "qa-a") && sees(inbox.a, "qa-b"), 8000, "presence")
  result.presence = true

  const pose = { id: "qa-a", x: 3.25, z: -1.5, yaw: 0.4, spd: 2.5, t: Date.now() }
  send(a, topic, "broadcast", { type: "broadcast", event: "pose", payload: pose }, ref++)
  await waitFor(() => inbox.b.some((m) => m.event === "broadcast" && m.payload?.event === "pose" && Math.abs(Number(m.payload?.payload?.x) - 3.25) < 0.001), 8000, "pose")
  result.position = true

  send(a, topic, "phx_leave", {}, ref++)
  send(b, topic, "phx_leave", {}, ref++)
  await new Promise((r) => setTimeout(r, 300))
  a.close()
  b.close()
  clearInterval(beat)
  result.left = true

  const crowdTopic = "realtime:truck-lot-qa-rate"
  const bots = []
  for (let i = 0; i < 6; i++)
    bots.push(await connect(`bot${i}`))
  const ear = await connect("ear")
  let got = 0
  listen(ear, (m) => {
    if (m.event === "broadcast" && m.payload?.event === "pose")
      got += 1
  })
  let refc = 1
  bots.forEach((ws, i) => send(ws, crowdTopic, "phx_join", join(`bot-${i}`), refc++))
  send(ear, crowdTopic, "phx_join", join("ear"), refc++)
  await new Promise((r) => setTimeout(r, 700))
  const started = Date.now()
  const pump = setInterval(() => {
    const t = Date.now()
    bots.forEach((ws, i) => {
      send(ws, crowdTopic, "broadcast", {
        type: "broadcast",
        event: "pose",
        payload: { id: `bot-${i}`, x: Math.sin(t / 400 + i) * 3, z: i * 1.5, yaw: 0.2, spd: 4.2, t: t / 1000 },
      }, refc++)
    })
  }, 200)
  await new Promise((r) => setTimeout(r, 2400))
  clearInterval(pump)
  await new Promise((r) => setTimeout(r, 400))
  const seconds = (Date.now() - started) / 1000
  result.bots = bots.length
  result.pose_messages = got
  result.seconds = Number(seconds.toFixed(2))
  result.msg_per_sec = Number((got / seconds).toFixed(2))
  result.rate_ok = result.msg_per_sec < 40 && result.msg_per_sec > 10
  bots.forEach((ws) => ws.close())
  ear.close()
  result.notes.push(`${bots.length} bots at 5 Hz measured ${result.msg_per_sec} msg/s`)
  result.ok = result.presence && result.position && result.left && result.rate_ok
} catch (err) {
  result.errors.push(String(err && err.stack ? err.message : err))
  result.ok = false
}

result.finished = new Date().toISOString()
fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, JSON.stringify(result, null, 2))
console.log(JSON.stringify(result, null, 2))
process.exit(result.ok ? 0 : 1)
