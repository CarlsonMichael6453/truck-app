"""Original vehicle sounds for Truck App.

Every file written here is synthesized in this script. No samples are copied
from a sound library. The project dedicates them to CC0. See CREDITS.md.
"""

from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
OUT = Path(__file__).resolve().parent


def env_exp(i: int, n: int, attack: float, decay: float) -> float:
    t = i / RATE
    att = min(1.0, t / max(attack, 1e-4))
    return att * math.exp(-t / max(decay, 1e-4))


def noise(rng: random.Random) -> float:
    return rng.uniform(-1.0, 1.0)


def lowpass(samples: list[float], cutoff: float) -> list[float]:
    a = min(1.0, cutoff / RATE * math.tau)
    y = 0.0
    out = []
    for sample in samples:
        y += (sample - y) * a
        out.append(y)
    return out


def write(name: str, samples: list[float], peak: float = 0.9) -> None:
    loudest = max(1e-6, max(abs(s) for s in samples))
    scale = peak / loudest
    path = OUT / f"{name}.wav"
    with wave.open(str(path), "w") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        frames = bytearray()
        for sample in samples:
            value = max(-1.0, min(1.0, sample * scale))
            frames += struct.pack("<h", int(value * 32767))
        handle.writeframes(frames)
    print(f"wrote {path.name} {len(samples) / RATE:.2f}s")


def tone_burst(freq: float, seconds: float, decay: float, rng: random.Random, grit: float) -> list[float]:
    n = int(RATE * seconds)
    phase = 0.0
    low = 0.0
    out = []
    for i in range(n):
        phase += freq / RATE
        low += (noise(rng) - low) * 0.18
        wave_v = math.sin(phase * math.tau) * 0.7 + math.sin(phase * 2.0 * math.tau) * 0.2
        out.append((wave_v + low * grit) * env_exp(i, n, 0.004, decay))
    return out


def engine_loop(base: float, seconds: float, seed: int) -> list[float]:
    rng = random.Random(seed)
    cycles = max(1, int(base * seconds))
    seconds = cycles / base
    n = int(RATE * seconds)
    out = []
    low = 0.0
    for i in range(n):
        t = i / RATE
        pulse = 0.55 + 0.45 * math.sin(t * base * 0.5 * math.tau) ** 2
        lope = 0.75 + 0.25 * math.sin(t * base * 0.25 * math.tau)
        saw = 2.0 * ((t * base) % 1.0) - 1.0
        low += (noise(rng) - low) * 0.08
        body = (
            math.sin(t * base * math.tau) * 0.45
            + math.sin(t * base * 2 * math.tau) * 0.22
            + math.sin(t * base * 3 * math.tau) * 0.1
            + saw * 0.12
            + low * 0.28
        )
        out.append(body * pulse * lope * 0.55)
    return out


def screech(seed: int, center: float) -> list[float]:
    rng = random.Random(seed)
    n = int(RATE * 0.85)
    band = 0.0
    out = []
    for i in range(n):
        t = i / RATE
        band += (noise(rng) - band) * 0.22
        wobble = 0.75 + 0.25 * math.sin(t * 7.0)
        tone = math.sin(t * center * math.tau) * 0.35 + math.sin(t * center * 1.5 * math.tau) * 0.15
        out.append((band * 0.7 + tone) * wobble * math.sin(min(1.0, t / 0.05) * math.pi * 0.5) * math.exp(-t * 0.6))
    return out


def crunch(seed: int) -> list[float]:
    rng = random.Random(seed)
    n = int(RATE * 0.55)
    out = [0.0] * n
    hits = 4 + seed % 3
    for h in range(hits):
        start = int(RATE * (0.02 + h * 0.07))
        freq = 180 - h * 28
        for i in range(int(RATE * 0.12)):
            idx = start + i
            if idx >= n:
                break
            t = i / RATE
            out[idx] += (math.sin(t * freq * math.tau) * 0.5 + noise(rng) * 0.6) * math.exp(-t * 28)
    return out


def glass(seed: int) -> list[float]:
    rng = random.Random(seed)
    n = int(RATE * 0.45)
    out = []
    highs = [3200, 4100, 5400, 2700]
    for i in range(n):
        t = i / RATE
        sparkle = sum(math.sin(t * f * math.tau) * math.exp(-t * (18 + (k * 4))) for k, f in enumerate(highs))
        out.append((sparkle * 0.25 + noise(rng) * 0.4 * math.exp(-t * 22)) * (1.0 if t > 0.002 else t / 0.002))
    return out


def scrape(seed: int) -> list[float]:
    rng = random.Random(seed)
    seconds = 0.7
    n = int(RATE * seconds)
    band = 0.0
    out = []
    for i in range(n):
        t = i / RATE
        band += (noise(rng) - band) * 0.35
        grit = abs(math.sin(t * 47.0)) 
        out.append(band * (0.35 + 0.65 * grit) * 0.8)
    # Seamless-ish ends.
    fade = int(RATE * 0.02)
    for i in range(fade):
        w = i / fade
        out[i] *= w
        out[-1 - i] *= w
    return out


def horn() -> list[float]:
    n = int(RATE * 0.62)
    out = []
    for i in range(n):
        t = i / RATE
        att = min(1.0, t / 0.02)
        rel = math.exp(-max(0.0, t - 0.42) * 10)
        tone = math.sin(t * 196 * math.tau) * 0.45 + math.sin(t * 247 * math.tau) * 0.35
        tone += math.sin(t * 392 * math.tau) * 0.12
        out.append(tone * att * rel)
    return out


def clunk(freq: float, seed: int) -> list[float]:
    rng = random.Random(seed)
    n = int(RATE * 0.28)
    out = []
    for i in range(n):
        t = i / RATE
        out.append((math.sin(t * freq * math.tau) * 0.7 + noise(rng) * 0.35) * math.exp(-t * 16))
    return out


def main() -> None:
    write("engine_idle", engine_loop(38.0, 2.0, 3))
    write("engine_mid", engine_loop(62.0, 1.5, 5))
    write("engine_high", engine_loop(96.0, 1.2, 8))
    write("tire_screech_a", screech(1, 1680))
    write("tire_screech_b", screech(2, 1940))
    write("tire_screech_c", screech(3, 1420))
    write("skid_a", screech(4, 640))
    write("skid_b", screech(5, 520))
    rng = random.Random(9)
    write("metal_light_a", tone_burst(920, 0.16, 0.05, rng, 0.4))
    write("metal_light_b", tone_burst(740, 0.18, 0.06, random.Random(10), 0.5))
    write("metal_mid_a", tone_burst(280, 0.28, 0.09, random.Random(11), 0.7))
    write("metal_mid_b", tone_burst(210, 0.3, 0.1, random.Random(12), 0.75))
    write("metal_heavy_a", tone_burst(90, 0.42, 0.14, random.Random(13), 0.9))
    write("metal_heavy_b", tone_burst(70, 0.48, 0.16, random.Random(14), 0.95))
    write("crunch_a", crunch(1))
    write("crunch_b", crunch(2))
    write("crunch_c", crunch(4))
    write("thud_a", tone_burst(78, 0.34, 0.12, random.Random(15), 0.55))
    write("thud_b", tone_burst(64, 0.36, 0.13, random.Random(16), 0.6))
    write("glass_a", glass(1))
    write("glass_b", glass(2))
    write("plastic_a", tone_burst(640, 0.12, 0.04, random.Random(17), 0.8))
    write("plastic_b", tone_burst(510, 0.14, 0.045, random.Random(18), 0.85))
    write("rattle_a", crunch(6))
    write("rattle_b", crunch(7))
    write("scrape_a", scrape(1))
    write("horn", horn())
    write("door_clunk", clunk(160, 21))
    write("tailgate", clunk(110, 22))
    write("spark", tone_burst(2400, 0.06, 0.015, random.Random(23), 0.3))


if __name__ == "__main__":
    main()
