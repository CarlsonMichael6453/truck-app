import { useEffect, useRef, useState } from "react"
import { Button } from "./ui/button"

export type StickerKind = "star" | "flame" | "sun" | "bolt" | "heart" | "shield"

type Placement = { kind: StickerKind; x: number; y: number }

const STICKERS: { kind: StickerKind; label: string }[] = [
  { kind: "star", label: "Star" },
  { kind: "flame", label: "Flame" },
  { kind: "sun", label: "Sun" },
  { kind: "bolt", label: "Lightning" },
  { kind: "heart", label: "Heart" },
  { kind: "shield", label: "Route shield" },
]

const CARD_W = 1000
const CARD_H = 760
const PHOTO = { x: 44, y: 44, w: CARD_W - 88, h: CARD_H - 150 }

function drawSticker(ctx: CanvasRenderingContext2D, kind: StickerKind, x: number, y: number, s: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.lineJoin = "round"
  if (kind === "star") {
    ctx.beginPath()
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? s : s * 0.45
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const px = Math.cos(a) * r
      const py = Math.sin(a) * r
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fillStyle = "#f2c56e"
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = "#8a5a18"
    ctx.stroke()
  } else if (kind === "flame") {
    ctx.beginPath()
    ctx.moveTo(0, s)
    ctx.bezierCurveTo(-s * 0.9, s * 0.45, -s * 0.55, -s * 0.1, -s * 0.28, -s * 0.55)
    ctx.bezierCurveTo(-s * 0.12, -s * 0.25, s * 0.05, -s * 0.3, s * 0.12, -s * 0.95)
    ctx.bezierCurveTo(s * 0.55, -s * 0.35, s * 0.85, s * 0.1, s * 0.62, s * 0.55)
    ctx.bezierCurveTo(s * 0.45, s * 0.85, s * 0.2, s, 0, s)
    ctx.closePath()
    const grad = ctx.createLinearGradient(0, s, 0, -s)
    grad.addColorStop(0, "#e2483d")
    grad.addColorStop(0.55, "#f07f2e")
    grad.addColorStop(1, "#f7c948")
    ctx.fillStyle = grad
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = "#8a2f1d"
    ctx.stroke()
  } else if (kind === "sun") {
    ctx.strokeStyle = "#d98a16"
    ctx.lineWidth = 5
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62)
      ctx.lineTo(Math.cos(a) * s * 0.95, Math.sin(a) * s * 0.95)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(0, 0, s * 0.52, 0, Math.PI * 2)
    ctx.fillStyle = "#f6b73c"
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = "#b96f0e"
    ctx.stroke()
  } else if (kind === "bolt") {
    ctx.beginPath()
    ctx.moveTo(s * 0.25, -s)
    ctx.lineTo(-s * 0.45, s * 0.18)
    ctx.lineTo(-s * 0.02, s * 0.18)
    ctx.lineTo(-s * 0.25, s)
    ctx.lineTo(s * 0.5, -s * 0.22)
    ctx.lineTo(s * 0.05, -s * 0.22)
    ctx.closePath()
    ctx.fillStyle = "#ffe45e"
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = "#a8740a"
    ctx.stroke()
  } else if (kind === "heart") {
    ctx.beginPath()
    ctx.moveTo(0, s * 0.85)
    ctx.bezierCurveTo(-s * 1.05, s * 0.1, -s * 0.72, -s * 0.85, 0, -s * 0.3)
    ctx.bezierCurveTo(s * 0.72, -s * 0.85, s * 1.05, s * 0.1, 0, s * 0.85)
    ctx.closePath()
    ctx.fillStyle = "#e14b5a"
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = "#8e2432"
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.moveTo(-s * 0.8, -s * 0.55)
    ctx.lineTo(s * 0.8, -s * 0.55)
    ctx.lineTo(s * 0.8, s * 0.1)
    ctx.bezierCurveTo(s * 0.8, s * 0.62, s * 0.4, s * 0.82, 0, s)
    ctx.bezierCurveTo(-s * 0.4, s * 0.82, -s * 0.8, s * 0.62, -s * 0.8, s * 0.1)
    ctx.closePath()
    ctx.fillStyle = "#f4f4f1"
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = "#1c1e22"
    ctx.stroke()
    ctx.fillStyle = "#1c1e22"
    ctx.fillRect(-s * 0.8, -s * 0.55, s * 1.6, s * 0.34)
    ctx.beginPath()
    ctx.arc(0, s * 0.28, s * 0.2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

export function Postcard({ image, onClose }: { image: string; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [selected, setSelected] = useState<StickerKind>("star")
  const [placed, setPlaced] = useState<Placement[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const photo = new Image()
    photo.onload = () => {
      ctx.fillStyle = "#f1e7d0"
      ctx.fillRect(0, 0, CARD_W, CARD_H)
      ctx.strokeStyle = "#c9b48a"
      ctx.lineWidth = 3
      ctx.strokeRect(14, 14, CARD_W - 28, CARD_H - 28)
      ctx.save()
      ctx.shadowColor = "rgba(30,20,10,0.35)"
      ctx.shadowBlur = 18
      ctx.shadowOffsetY = 6
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(PHOTO.x - 10, PHOTO.y - 10, PHOTO.w + 20, PHOTO.h + 20)
      ctx.restore()
      // Cover-fit the captured frame into the photo window.
      const scale = Math.max(PHOTO.w / photo.width, PHOTO.h / photo.height)
      const dw = photo.width * scale
      const dh = photo.height * scale
      ctx.save()
      ctx.beginPath()
      ctx.rect(PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h)
      ctx.clip()
      ctx.drawImage(photo, PHOTO.x + (PHOTO.w - dw) / 2, PHOTO.y + (PHOTO.h - dh) / 2, dw, dh)
      ctx.restore()
      for (const item of placed) {
        drawSticker(ctx, item.kind, PHOTO.x + item.x * PHOTO.w, PHOTO.y + item.y * PHOTO.h, 40)
      }
    }
    photo.src = image
  }, [image, placed])

  const place = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    // The canvas is letterboxed by object-contain; map through the drawn rect.
    const scale = Math.min(rect.width / CARD_W, rect.height / CARD_H)
    const drawnW = CARD_W * scale
    const drawnH = CARD_H * scale
    const offX = (rect.width - drawnW) / 2
    const offY = (rect.height - drawnH) / 2
    const cx = ((event.clientX - rect.left - offX) / drawnW) * CARD_W
    const cy = ((event.clientY - rect.top - offY) / drawnH) * CARD_H
    const x = (cx - PHOTO.x) / PHOTO.w
    const y = (cy - PHOTO.y) / PHOTO.h
    if (x < 0 || x > 1 || y < 0 || y > 1) return
    setPlaced((items) => [...items, { kind: selected, x, y }])
  }

  const download = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = "truck-postcard.png"
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 4000)
    }, "image/png")
  }

  const share = async () => {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
      if (!blob) return
      const file = new File([blob], "truck-postcard.png", { type: "image/png" })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
      } else {
        download()
      }
    } catch {
      // A dismissed share sheet is not an error worth surfacing.
    }
  }

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-ink/95 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-[0.16em] text-copper">Bay postcard</p>
        <button type="button" className="text-sm text-cream" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="mt-1 text-sm text-muted">Pick a sticker, then tap the photo to place it.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {STICKERS.map((sticker) => (
          <button
            key={sticker.kind}
            type="button"
            aria-pressed={selected === sticker.kind}
            onClick={() => setSelected(sticker.kind)}
            className={`rounded-full px-3 py-2 text-xs font-semibold ${selected === sticker.kind ? "bg-copper text-ink" : "bg-panel-2 text-cream"}`}
          >
            {sticker.label}
          </button>
        ))}
      </div>
      <div className="mt-3 min-h-0 flex-1">
        <canvas
          ref={canvasRef}
          width={CARD_W}
          height={CARD_H}
          className="h-full w-full touch-none rounded-xl object-contain"
          onPointerDown={place}
          aria-label="Postcard canvas. Tap the photo to place the selected sticker."
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={download}>Download PNG</Button>
        <Button variant="secondary" onClick={share}>
          Share
        </Button>
        <Button
          variant="secondary"
          disabled={!placed.length}
          onClick={() => setPlaced((items) => items.slice(0, -1))}
        >
          Undo sticker
        </Button>
        <Button variant="secondary" disabled={!placed.length} onClick={() => setPlaced([])}>
          Clear
        </Button>
      </div>
    </div>
  )
}
