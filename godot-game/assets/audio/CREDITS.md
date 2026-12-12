# Audio credits

Every file in this folder is an original synthesis made by `synthesize.py` for this game. No recording from Freesound, Kenney, OpenGameArt, or any other library is included.

The sounds are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| File | What it is |
| --- | --- |
| `engine_idle.wav`, `engine_mid.wav`, `engine_high.wav` | Layered engine loops. Idle lope, mid harmonics, and a higher layer. Pitch and mix follow rpm. |
| `tire_screech_a/b/c.wav` | Tire squeal variants. Pitch and level follow slip. |
| `skid_a.wav`, `skid_b.wav` | Lower skids for a slide. |
| `metal_light_a/b.wav` | Light metal smacks. |
| `metal_mid_a/b.wav` | Mid metal impacts. |
| `metal_heavy_a/b.wav` | Heavy metal impacts. |
| `crunch_a/b/c.wav` | Multi-hit crumple. |
| `thud_a.wav`, `thud_b.wav` | Landings and suspension bottoming. |
| `glass_a.wav`, `glass_b.wav` | Glass shatter. |
| `plastic_a.wav`, `plastic_b.wav` | Plastic cracks, used when a lamp housing breaks. |
| `rattle_a.wav`, `rattle_b.wav` | Debris rattle. |
| `scrape_a.wav` | Sliding along a wall or barrier. |
| `horn.wav` | Two-note horn. Not a real manufacturer's interval. |
| `door_clunk.wav` | Door clunk. |
| `tailgate.wav` | Tailgate clunk. |
| `spark.wav` | Short spark tick. |
| `trail_music.wav` | Eight-bar trail loop at 112 bpm. Rendered from the music recipe in the web app's `src/game/sfxSynth.ts`, not by `synthesize.py`. Original too. |

UI ticks, coins, and the bay room tone are still built in `scripts/sfx.gd` at runtime. Those are original too.
