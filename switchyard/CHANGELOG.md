# Switchyard Truck Club 0.9 · Candidate notes

## After 0.9: server, networking and test pass

Branch `claude/bold-cannon-2apjfl`, from `main` at `98b0a35`. Server, shared logic and tests; the art, interface, Windows entry point and packaging scripts are as they were. Not merged, not deployed.

### What a player would notice

| Before | Now |
| --- | --- |
| Online steering was softer than solo and a hiccup in the connection pulled the truck back, by more than six metres after a 300 ms stall at speed | Online steering answers exactly like solo at 100 to 300 ms. A stall of up to a second and a half costs nothing; only a longer loss of input stops the truck |
| A phone that changed network was told its seat had "expired" and was dropped to solo | It is back in the same meet within seconds, same seat, same truck |
| A dropped seat was held 30 seconds | Three minutes, long enough for a call. A dropped host hands the meet on after 45 seconds and returns as a guest |
| A guest could block the host and stay in the room, unseen and unremovable | Blocking the host takes you out of their meet, and the dialog says so |
| A removed guest could come back from a fresh browser profile with the same code | Removing someone replaces the invite code |
| A report vanished after an hour and nobody could read it | With an operator data folder it is kept with enough context to act on, and the report screen says what is kept and for how long |
| A meet ended at four hours without warning | A warning at ten minutes and one minute; the host can extend |
| A parked truck kept sending | A parked truck sends nothing |

### What changed underneath

- **Driving.** An optional tick-accurate input stream on wire v3. The authority integrates each reported step once, in order, never faster than real time; the client replays unacknowledged steps on the authority's pose (`shared/predict.mjs`) and eases real differences. A 0.9 client is still served as before.
- **Moderation and ownership.** The host can always see and manage every seat. Per-visitor budgets for sockets, requests and rooms, behind one operator-named proxy header. Durable reports, a device deny list and an operator command line (`server/admin.mjs`) with no network path.
- **Reconnect.** Seat takeover on resume, tolerance for a lost ticket rotation, seat reclaim by the same device, a silence watchdog and retries for the whole grace period on the client.
- **Club features, rules only.** Permanent clubhouses, convoy formation and radio layers, the convoy chord, Build-Off and Secret Santa. No screens yet. An operator-made clubhouse code can already be entered from the existing Crew sheet.
- **Tests.** 135 core tests where there were 34. A virtual-clock harness, recorded physics and network fixtures, a message fuzz, a before-and-after measurement script and a rendered two-player network check. A separate CI workflow that cannot deploy.
- **Reviewed twice more.** Two independent reviews of this branch and a fuzz of the room protocol found 34 further problems in the new clubhouse, report, limit and activity rules, most of them small. All but two deliberate trade-offs are fixed with regression tests: reports and new clubhouses are counted per visitor, a clubhouse has a renewable invite and a separate door for its roster, a keeper or founder can always get a seat in their own clubhouse, a host's block cannot move someone above them, and a block made after an activity's draw is honoured at the reveal.

Five working documents in the source go with this pass: `docs/QA-SERVER.md` (what was verified and what was not), `docs/SECURITY.md` (access boundaries and remaining risks), `docs/CLUB.md` (club features), `docs/PLAN.md` (the next ideas) and `docs/HANDOFF.md`. The [network page](docs/NETWORK.md) describes the new behaviour.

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
