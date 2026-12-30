# Switchyard Truck Club 0.9 · Candidate notes

## What changed for players

| Before | In the candidate |
| --- | --- |
| Godot garage, trail runs, lot and test store | A shared garage and open coastal drive with every part available. Three optional timed routes can also be driven as a cooperative relay. |
| Existing fictional fleet and Blender assets | All fifteen catalog identities, reinterpreted as procedural truck models with shaped panels, a working tailgate, suspension, steering, tread, upholstery, gauges, cabin lighting and custom liveries. The old meshes remain intact. |
| Client-reported public lot positions | Private six-person rooms with signed guest keys, validated builds, server-simulated driving, interpolation, host transfer, privacy filters and expiring invitations. |
| One driver's garage | Watch a friend's edits, try a copy, offer a new design privately, accept it with undo, trade an importable truck picture offline, arrange a group shot or follow their truck. |
| Trail scenery | Pier 06, a working wharf, Redspan bridge, lighthouse, market stalls, woodland pass and layered coastal skyline. Choose four times and clear skies, mist or rain. |
| Existing saves | New independent garage with 50 edits of history, 16 named presets, per-model settings, last-good recovery, portable individual JSON, limited classic import and editable GLB exports. |
| Touch refinements on main | Responsive controls, pinch, simultaneous pedals and steering, swapped layout, keyboard, standard controller support, camera choices and accessibility settings. |

The 35 customizable fields include two independent colors, six paint finishes, four body kits, four grilles, three mirror styles, 12 wheel designs, six rim finishes, six treads, 16–24 inch rims, lift from −3 to +9 inches, four spring setups, damping, offset, bed gear, bumpers, lighting, engine tuning, trim, upholstery, seats, stripes and door art. The factory model is the 36th field. The game favors an arcade drive. The handling and power values are game tuning, with no claim of real vehicle simulation.

The old lane runner, wallet, test purchases, weekly objectives, Supabase world and its account data are intentionally outside the candidate. The new routes and photo album have no unlock gates. Travel gives each crew member their own space. Passing through another truck gradually hides its body to keep the view clear. There is no collision damage or player-to-player ramming. The project does not use the previous live backend.

## Why a parallel browser player

The starting revision was `732ea7420dc6b0515ad27d4be22e7881d21f38e7` of [CarlsonMichael6453/truck-app](https://github.com/CarlsonMichael6453/truck-app/tree/732ea7420dc6b0515ad27d4be22e7881d21f38e7). The history showed the React retirement in #17, the Godot garage and Realtime work in #18, and the touch and audio fixes in #19. The baseline had a Godot 4.5.2 project, 15 fictional truck bodies, modular parts, authored Blender sources, a self-check and capture paths.

A clean archive of the Godot files ran with isolated application data and the matching portable editor. The self-check reached `SELF_CHECK_OK`. The native rendering capture still logged ten null-tree errors and ten attempts to call `get_visible_rect` on a null object while changing garage parts. That difference is why the new tests also drive the rendered player, export files and restart the packaged Windows window. No production lot connection or test purchase was needed.

The browser approach keeps the simulation, catalog and network rules shared between client and server. It allows a single, self-contained solo HTML, lightweight touch-first web shell, separate authoritative Node service and Windows WebView2 entry point. It also avoids needing a console SDK, Android toolchain, Mac or hosting account just to try a build. The tradeoffs include browser storage behavior, WebGL 2 and Web Audio support, and the need for a device and network validation pass before any wider rollout.

## Art and performance work

- Rebuilt the 3D assets as editable generation code. Interiors, detailed wheel faces, lamp housings, sidewalls, dash readouts, lighting, stickers, vehicle silhouettes and coastal landmarks use local source. Pickers use renders of those same assets.
- Batched static geometry, instanced shared wheels, cell-based culling, distant foliage variants, bounded render buffers, selective reflections and shader warmup reduce mobile rendering work. A 30 fps cap and Eco mode are available. Auto starts touch devices at Balanced and can lower quality after sustained slow frames.
- Under motion, tires sample the actual rendered road triangles and terrain. The fixed-step authority handles steering, grip, braking, reverse, surfaces, recovery and obstacles. The camera avoids buildings and supports an immediate look back.
- In a crowded meet, signals and the driver being followed get the first available space above the trucks. Offscreen calls arrive through the crew radio. The optional frame counter steps aside while the radio is active.
- Reduced idle network traffic by sending roster changes separately, packing motion updates and suppressing unchanged high-frequency snapshots. Design offers, progress, destination changes and room management are permission checked.
- The sound mix blends eight original CC0 vehicle effects with synthesized ambience and UI feedback. No new music, paid services, ads or public multiplayer entries were added.

## Preservation and scope

Changes live in a new `switchyard/` subtree on local branch `astra/switchyard-social` in a separate checkout. The original repository's main tip, Godot sources, Blender assets, saves and prior builds were left untouched. The branch has not been pushed or merged. No live deployment, release, account enrollment, store submission, code signing or console certification has taken place.

See the [player and build guide](README.md), [network boundary](docs/NETWORK.md) and [verification record](docs/QA.md).
