#!/usr/bin/env python3
"""Cut the official KoiFlame sheet into transparent decals.

Reads art/brand/koiflame-logo-sheet.png and koiflame-koi-mark.png.
Writes the five decal PNGs under assets/livery/decals/. Does not redraw the
mark or the wordmark. The standalone mark replaces the koi in both lockups
so the edges stay the official silhouette. Blue-pink uses the same silhouette
with the sheet's blue-to-pink colorway.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / "art" / "brand"
OUT = ROOT / "assets" / "livery" / "decals"


def smoothstep(edge0, edge1, value):
    t = np.clip((value - edge0) / max(edge1 - edge0, 1e-6), 0, 1)
    return t * t * (3 - 2 * t)


def key_rgba(rgb):
    pixels = rgb.astype(np.float32)
    mag = pixels.max(axis=2)
    luma = 0.2126 * pixels[:, :, 0] + 0.7152 * pixels[:, :, 1] + 0.0722 * pixels[:, :, 2]
    sat = mag - pixels.min(axis=2)
    # Pixels are painted on black. Alpha follows the brightest channel so the
    # ivory word stays ivory and the flame glow stays orange, not a gray veil.
    raw = np.clip(mag / 255.0, 0, 1)
    gate = smoothstep(20.0, 58.0, mag)
    text = (luma > 155.0) & (sat < 58.0)
    alpha = raw * np.where(text, np.maximum(gate, 0.85), gate)
    core = Image.fromarray(((mag > 78).astype(np.uint8) * 255), "L")
    glow = np.array(core.filter(ImageFilter.GaussianBlur(radius=14))).astype(np.float32) / 255.0
    local = np.clip(glow * 1.65, 0, 1)
    local = np.maximum(local, np.where((mag > 140) | text, 1.0, 0.0))
    alpha = np.clip(alpha * local, 0, 1)
    alpha = np.where(mag < 12.0, 0.0, alpha)
    safe = np.maximum(alpha, 1e-4)
    straight = np.clip(pixels / safe[:, :, None], 0, 255)
    straight = np.where(alpha[:, :, None] < 0.012, 0, straight)
    return np.dstack([straight, alpha * 255.0]).astype(np.uint8)


def feather(arr):
    alpha = Image.fromarray(arr[:, :, 3], "L")
    blurred = np.array(alpha.filter(ImageFilter.GaussianBlur(radius=0.9)))
    pixels = arr[:, :, :3].astype(np.float32)
    luma = 0.2126 * pixels[:, :, 0] + 0.7152 * pixels[:, :, 1] + 0.0722 * pixels[:, :, 2]
    sat = pixels.max(2) - pixels.min(2)
    hard = (luma > 188) & (sat < 36) & (arr[:, :, 3] > 200)
    merged = np.where(hard, np.maximum(arr[:, :, 3], blurred), blurred)
    merged = np.where((arr[:, :, 3] < 3) & (blurred < 10), 0, merged)
    out = arr.copy()
    out[:, :, 3] = merged.astype(np.uint8)
    return out


def bbox_of(alpha, threshold):
    ys, xs = np.where(alpha > threshold)
    return [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]


def crop_pad(arr, pad=16, threshold=12):
    box = bbox_of(arr[:, :, 3], threshold)
    cropped = arr[box[1] : box[3] + 1, box[0] : box[2] + 1]
    canvas = np.zeros((cropped.shape[0] + pad * 2, cropped.shape[1] + pad * 2, 4), np.uint8)
    canvas[pad : pad + cropped.shape[0], pad : pad + cropped.shape[1]] = cropped
    return canvas


def trim(image, threshold=8):
    arr = np.array(image.convert("RGBA"))
    box = bbox_of(arr[:, :, 3], threshold)
    return Image.fromarray(arr[box[1] : box[3] + 1, box[0] : box[2] + 1], "RGBA")


def recolor_bluepink(image):
    arr = np.array(image).astype(np.float32)
    luma = (0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]) / 255.0
    height = luma.shape[0]
    ys = np.linspace(0, 1, height)[:, None]
    mix = np.clip(smoothstep(0.42, 0.92, luma) + (1.0 - ys) * 0.22, 0, 1)
    blue = np.array([42, 128, 255], np.float32)
    pink = np.array([255, 64, 176], np.float32)
    white = np.array([255, 236, 255], np.float32)
    color = blue * (1 - mix)[:, :, None] + pink * mix[:, :, None]
    highlight = smoothstep(0.78, 0.96, luma)[:, :, None]
    color = color * (1 - highlight) + white * highlight
    out = np.zeros_like(arr)
    out[:, :, :3] = np.clip(color, 0, 255)
    out[:, :, 3] = arr[:, :, 3]
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def paste_mark(lock_arr, mark):
    alpha = lock_arr[:, :, 3]
    columns = (alpha > 24).sum(axis=0).astype(float)
    columns = np.convolve(columns, np.ones(11) / 11, mode="same")
    left = int(len(columns) * 0.55)
    peak = max(10, int(np.argmax(columns[:left])))
    gap = peak + int(np.argmin(columns[peak:left]))
    sub = alpha[:, :gap]
    ys, xs = np.where(sub > 18)
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    out = lock_arr.copy()
    margin = 8
    y_slice = slice(max(0, y0 - margin), y1 + margin + 1)
    x_slice = slice(max(0, x0 - margin), min(out.shape[1], x1 + margin + 1))
    out[y_slice, x_slice] = 0
    target_h = max(8, y1 - y0)
    target_w = max(8, x1 - x0)
    scale = min(target_h / mark.height, target_w / mark.width)
    size = (max(8, int(round(mark.width * scale))), max(8, int(round(mark.height * scale))))
    scaled = mark.resize(size, Image.Resampling.LANCZOS)
    base = Image.fromarray(out, "RGBA")
    origin = ((x0 + x1) // 2 - size[0] // 2, (y0 + y1) // 2 - size[1] // 2)
    base.paste(scaled, origin, scaled)
    return np.array(base)


def save_png(path, arr):
    Image.fromarray(arr, "RGBA").save(path, optimize=True)
    print(path.name, arr.shape[1], arr.shape[0])


def main():
    sheet = np.array(Image.open(BRAND / "koiflame-logo-sheet.png").convert("RGB"))
    mark = trim(Image.open(BRAND / "koiflame-koi-mark.png"))
    # 2x keeps the decal sharp when it sits on a full-size door.
    mark_large = mark.resize((mark.width * 2, mark.height * 2), Image.Resampling.LANCZOS)
    panels = {
        "koiflame_wordmark_default.png": (68, 90, 826, 530, 36),
        "koiflame_wordmark_bluepink.png": (880, 90, 1650, 530, 36),
        "koiflame_lockup_default.png": (68, 575, 826, 1005, 16),
        "koiflame_lockup_bluepink.png": (880, 575, 1650, 1005, 16),
    }
    keyed = {}
    for name, (x0, y0, x1, y1, skip) in panels.items():
        panel = sheet[y0 + skip : y1, x0:x1]
        keyed[name] = crop_pad(feather(key_rgba(panel)))
    locks = {
        "koiflame_lockup_default.png": paste_mark(keyed["koiflame_lockup_default.png"], mark),
        "koiflame_lockup_bluepink.png": paste_mark(keyed["koiflame_lockup_bluepink.png"], recolor_bluepink(mark)),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for name in ("koiflame_wordmark_default.png", "koiflame_wordmark_bluepink.png"):
        save_png(OUT / name, keyed[name])
    for name, arr in locks.items():
        save_png(OUT / name, crop_pad(arr, 12, 8))
    mark_large.save(OUT / "koiflame_koi_mark.png", optimize=True)
    print("koiflame_koi_mark.png", mark_large.size[0], mark_large.size[1])


if __name__ == "__main__":
    main()
