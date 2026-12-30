# Switchyard 0.9 · Verification record

**This record describes the 0.9 artifacts built from `main` at `98b0a35`.** The server and networking pass that followed changed `client/room.mjs`, `client/main.mjs` and a few strings in `client/sheets.mjs` and `client/actions.mjs`, so a build of that branch has different fingerprints and the rendered checks below have to be run again on it. What was and was not verified for that pass is in `docs/QA-SERVER.md`.

**Private Windows and web candidate.** These checks ran on one Windows PC. They exercise the production game, a local room authority, synthetic participants and an extracted Windows package. There was no public deployment or connection to the previous project’s production lot.

## Artifacts under test

| Artifact | Fingerprint |
| --- | --- |
| Web shell | `a61c9dd728336e90` |
| Offline HTML · 2,330,813 bytes | SHA-256 `a7011e5014817361ca8ce1d07c9ad2ad9119a15bb0932463f80d2f6c79af21ac` |
| Windows x64 ZIP · 37,885,034 bytes | SHA-256 `a22f336827b6020280b73bfba081f39478c93c4392a3f4de68e7f52168c59327` |
| Switchyard.exe | SHA-256 `096561473feff1da80026fa103cdd729a748522a21a57238d1b1d51fbadedba7` |

The Windows and web players use the same compiled web assets. The Windows script compared the extracted archive with all 59 files in its staging tree, checked each web file against `dist/web`, ran the extracted EXE from a path with spaces, and restarted it against the same isolated test profile. There were two clean authority exit codes and no remaining game child processes. A separate smoke test also passed from the staging directory during development.

### Equipment and limits

The PC reported Windows 11 x64, an Intel Core Ultra 9 290HX Plus, approximately 15.4 GiB of usable RAM and an NVIDIA GeForce RTX 5070 Ti Laptop GPU. Hardware acceleration in the Edge tests reported **Intel Graphics via ANGLE and Direct3D 11**. The NVIDIA temperature reading applies to that adapter. It does not establish CPU, integrated-GPU or phone temperature. The CPU sensor was unavailable. AC power, available memory, disk space, competing processes and the available GPU reading were checked before intensive runs. No drivers, firewall rules or system certificate stores were changed.

The tools included Node 24.24.0, Edge and WebView2 Runtime 159.0.4402.78, Playwright Core 1.62.1, Windows WebKit 26.5, WebView2 SDK 1.0.4402.50, glTF Validator 2.0.0-dev.3.10, the installed 64-bit .NET Framework C# compiler, OpenSSL for a disposable loopback TLS fixture and FFmpeg for offline capture and decode. Browser profiles, local data and packages stayed separate from the original game.

## Results

The final player digest matched across **24 sequential verification commands**. These included the 34 core tests, two browser engines, rendered player workflows, signed multiplayer, exported artwork, complete relays, performance sampling and gameplay capture. The extracted Windows checks ran separately. The package includes matching JSON run receipts in the showcase’s `evidence` directory. The browser checks use isolated profiles or explicitly disposable local servers.

| Area | What passed |
| --- | --- |
| Core regressions | 34 tests, zero failures or skips. All 15 trucks drove the three routes in deterministic simulations, for 45 completions. Tests cover build fields, damaged and denied storage, setup conversion, grip, braking, steering, suspension, terrain contact, obstacles, reverse, event geometry and wire validation. |
| Workshop | The rendered player cycled through all models, eight tabs, typed color, paint, body, wheel and tread changes, stance, damping, lights, trim, seat, wheel grip, tint, stripe, number and door graphic controls. Undo, redo, compare, preset save, reload, deletion cancellation, JSON round trip and malformed input were exercised. |
| Touch and layout | Edge captured 320×568, 360×640, 393×852, 844×390, 768×1024, 1440×900 and 1920×860 layouts. Picker tests checked 15 distinct vehicle renders, 12 distinct rim previews and clipping. Touch injection covered two-finger zoom, orbit, simultaneous throttle and analog steering, release, swapped controls and orientation changes. In a six-member meet, crew labels, offscreen messages, the dash and touch controls were checked for overlap at five sizes. |
| PC and accessibility | Keyboard drive, brake, reverse, recovery, pause, camera cycling and look-back. A virtual standard gamepad exercised triggers, truck choice, camera, directional focus, menu and back. UI checks toggled larger text, contrast, reduced motion, hidden names, touch overrides, quality and frame target, then reloaded state. No physical controller or screen-reader audit was performed. |
| Photos and sound | Edge decoded all eight bundled effects and started engine and effect sources. In a monochrome capture, the largest sampled difference between RGB channels was zero in both Edge and WebKit. The photo download check inspected the PNG header and dimensions. Group framing, a pier stamp and restart persistence passed. Windows WebKit tested graphics and interaction only. Its test runtime lacked web audio. |
| Build cards | Three custom pictures exported through the phone layout and imported into another Edge profile offline. A fourth round trip ran in Windows WebKit. Uncropped 1080×1350 PNGs and 432×540 JPEG copies at quality 0.65 restored all fields. Storage stayed unchanged during preview. Applying and undoing restored the original. A damaged strip failed. The share action was intercepted with a test stub, with no recipient or outgoing file. |
| 3D files | The actual Builds export produced all 15 stock GLBs plus a modified truck. The custom truck also exported in Windows WebKit. The Khronos validator returned zero errors and zero warnings. Factory files contain 50,650–62,830 triangles each and total 35,328,900 bytes. Materials, embedded resources, wheel transforms and build metadata were checked. |
| Offline availability | A local secure shell installed 20 cache entries. An offline cold navigation reopened in 326 ms with the saved paint. An independent secure-loopback reload took 344 ms offline. The standalone HTML entered play with no room requests. These times are samples from this machine. |
| Windows archive | Offscreen WebView2 tests ran the actual packaged EXE. The first profile selected paint and wheels, saved a named preset, accelerated, took a photo and hosted a meet. A second profile followed an invite, remained outside until Join, entered with guest privileges, changed to a blue Sundial and appeared in a group photo. After guest exit, the host continued alone. On restart the preset and paint were present and the 1080-pixel build card opened. |

## Multiplayer

Two isolated, fully rendered browser clients signed in as distinct device guests. Other tests used a third bystander for private suggestions, a separate room for isolation and five independent signed peers alongside one rendered client for capacity and group shots. These connections used real WebSockets. All of them stayed on this PC.

- Entering a link only prefilled an invitation and removed the fragment. Invalid invitations, stale challenges, another guest’s resume token, replay, lock, rotation, host-only commands, oversized or ill-typed messages, invalid parts, unsolicited state writes and out-of-range actions were exercised. Limits, host expiry and the six-driver cap were checked.
- A guest changed model, paint and rims while another inspected it. A private suggestion stayed in the two parties’ flow. Preview, adoption, undo, declining, a muted sender and a target switching models were tested. Offscreen signals, mute and unmute, temporary report receipt, block, removal, transfer and room teardown passed.
- The authority simulated motion. The player applied interpolation and local steering prediction. The tests checked 3,900 compact pose round trips, releasing stale controls, synchronized weather, stopping, parked positions, non-ramming passes, and matching gate credit on both screens. A forcibly dropped socket reconnected with a rotated ticket. Explicit resume after page reload also worked.
- A disposable TLS fixture used one in-memory certificate and a test-only browser trust scope on 127.0.0.1. Two players used HTTPS and WSS over TLS 1.3. The fixture applied 75 ms of delay with sinusoidal variation up to 27 ms per direction. This exercises the application under latency. It does not measure a real network, a remote relay, NAT traversal or cellular handoff.

| Two-client loopback sample | Upstream bytes/s per client | Downstream bytes/s per client |
| --- | ---: | ---: |
| Garage, idle | 0 | 133 |
| Driving | 1,442 | 4,381 |
| Paused | 0 | 200 |

Counts come from the local proxy’s application traffic over short windows, averaged between the two clients. They exclude network and encryption overhead. Signed guest keys establish continuity for one browser profile. They do not prove a person’s identity. See [network scope and operational requirements](NETWORK.md) for ticket lifetimes, limits, privacy and prerequisites.

### Full relay drives

Each run opened two independent browser contexts at 1280×768 and 412×872. The first driver hosted and the second explicitly joined the offered event. A controller fixture read the test authority’s current coordinates and issued normal virtual-gamepad inputs. It never teleported trucks to gates, edited scores or wrote player positions. Both drivers alternated the lead and the server chose who crossed each gate.

| Route | Weather | Gates | Driver credits | Both finish displays | Saved distance in metres | Impacts |
| --- | --- | ---: | --- | --- | --- | ---: |
| Mill circuit | Clear | 14 | 8 + 6 | 1:05.59 | 842 / 852 | 0 |
| Beacon drive | Rain | 17 | 8 + 9 | 1:23.25 | 1,169 / 1,207 | 0 |
| Cedar pass | Clear | 43 | 22 + 21 | 3:28.86 | 2,690 / 2,704 | 0 |

Both clients agreed on each finish, contribution total and trip count. The individual odometers persisted without replacing solo records. Additional geometry tests covered all 36 multiplayer landmark slots and all 444 possible six-driver starting or late-join positions across 74 relay gates.

A development run revealed that the test drivers’ permanent speed difference left one nearly half a kilometre behind on the longest route. The fixture now paces the pair by progress along the road and uses separate lanes. The original distance and impact assertions are still enforced. Multiplayer mileage uses deltas in the authority’s odometer, excluding respawns, corrections and repeated packets.

### Six-driver relay under interruption

The 1024×640 rendered player hosted a second Mill circuit run. Five other synthetic drivers used the same signed WebSocket join process and ordinary drive messages. All six chose different trucks. The last driver waited for gate three before opting in. After gate seven, the second driver lost its socket for more than 1.35 seconds. Its odometer stopped while the others continued. It proved possession of the same key and rejoined with a rotated ticket, original seat, vehicle and event membership.

All six clients received a finish of **1:04.14**. Their gate credits of **4, 2, 2, 2, 2 and 2** agreed with the rendered results. Travel was 845, 837, 826, 851, 830 and 675 metres respectively. The test drivers observed no obstacle impacts. Each protocol client received 1,266 snapshots containing all six poses. Average received application payloads were 13,306–13,617 bytes/s per protocol client in this short run. These measurements include local event updates and exclude WebSocket framing, TLS and TCP overhead. The host then closed the room. The server released the room, guest and ticket entries.

The performance counter in the first countdown image reads 10 fps. Its window included loading the coast and creating the crew. The game skips regular drawing during the scene transition. Thirteen subsequent gate samples ranged from 59.8 to 60.1 fps. The first visit still has noticeable setup time. On a slower phone the delay and simultaneous arrivals need a separate check. See `evidence/full-grid.json` for the unrounded finish, credits, travel, packet counts and sampled frame rates.

## Performance on this PC

Edge ran at a 60 fps target. Each cell below averages five successive game telemetry samples after two warmup intervals. The rendered buffer may be smaller than the window, especially in a garage with a visible parts panel. The desktop viewport was 1440×900. The simulated touch viewport was 393×852 at device pixel ratio 2. The desktop ran both sets. The 95th-percentile column averages the frame-time percentiles reported in those five intervals, in milliseconds.

| Viewport | Scene | Quality | Render buffer | Mean fps | Lowest interval fps | 95th percentile, ms | Mean calls |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| Desktop | Garage | Eco | 773×640 | 60.0 | 59.9 | 18.2 | 83.2 |
| Desktop | Garage | Balanced | 1005×832 | 59.9 | 59.7 | 18.2 | 81.2 |
| Desktop | Garage | Showcase | 1005×832 | 60.0 | 59.9 | 18.1 | 88.2 |
| Desktop | Harbor | Showcase | 1440×900 | 60.0 | 60.0 | 18.0 | 126.6 |
| Desktop | Harbor | Balanced | 1280×800 | 60.0 | 59.8 | 18.2 | 122.4 |
| Desktop | Harbor | Eco | 890×556 | 60.0 | 59.9 | 18.2 | 118.0 |
| Desktop | Night rain | Balanced | 1280×800 | 60.0 | 59.9 | 18.0 | 123.2 |
| Desktop | Cockpit | Showcase | 1440×900 | 60.0 | 59.9 | 18.7 | 171.0 |
| Touch | Garage | Eco | 393×344 | 60.0 | 59.8 | 18.9 | 83.0 |
| Touch | Garage | Balanced | 621×544 | 60.0 | 59.9 | 19.4 | 81.2 |
| Touch | Garage | Showcase | 786×688 | 60.1 | 59.8 | 18.0 | 88.8 |
| Touch | Harbor | Showcase | 786×1704 | 60.0 | 59.8 | 18.1 | 93.6 |
| Touch | Harbor | Balanced | 621×1346 | 60.0 | 59.8 | 18.0 | 92.8 |
| Touch | Harbor | Eco | 393×852 | 60.0 | 59.8 | 18.2 | 92.6 |
| Touch | Night rain | Balanced | 621×1346 | 59.9 | 59.8 | 18.3 | 106.2 |
| Touch | Cockpit | Showcase | 786×1704 | 59.9 | 59.7 | 18.1 | 136.8 |

The six-driver Balanced garage photo recorded 60.0 fps, 223 calls and 32 textures in a separate spot check. The pier shot recorded 59.9 fps and 228 calls. These are short samples with one renderer and five independent signed peers. The repeat test below exercises longer sessions. Three.js counters reflect the sampled render pass and do not measure total GPU utilization.

One 393×852 offline transition run measured a first drive entry of 989 ms and a later return to driving of 20 ms. The longest animation-frame interval observed during that first entry was 101 ms. Paint and pearl selections took 19 ms and 15 ms in that sample. Rim selection took 83 ms, with a 50 ms frame interval. UI action timings include automation and waiting for the requested view. They are separate from steady frame rate. Holding rear view changed the mean RGB difference by 37 units, returning to 4 after release.

### Repeated changes and graphics recovery

A 393×852 touch layout cycled the host through all 15 trucks three times while five connected guests also changed models and parts. Across 45 local and 225 remote replacements, each crew returned to the same lineup. After the first drive, sampled counts in the three garage visits were 339, 339 and 340 geometry objects. The three pier visits showed 351, 352 and 352. All six warmed samples showed 61 textures and reported 59.9–60.2 fps. Small stable counter ranges are encouraging. They cannot establish that a process is leak-free over hours.

The test deliberately interrupted and restored the WebGL context. The game reopened with saved paint and a named preset. It waited for a deliberate **Resume** choice. The host returned to the six-driver meet with its privileges intact. Ending the meet cleared the server’s rooms, tickets and active guest table.

## Gameplay evidence

The showcase contains real frame captures from the running production game. The capture tools read only the game tab and its Web Audio mix. The recordings use no microphone, desktop capture, external music or prerendered vehicle animation. Video was encoded as H.264 with AAC audio and decoded to check dimensions and audio levels. The highlights edit cuts between the other six clips at normal speed. The design clip places the two live client views side by side. The relay clip shows the start of a route. The separate convoy follows the coast without entering an event. Its six independently signed drivers covered 330–342 metres apiece. Their closest sampled centre-to-centre separation was 4.54 metres. The rear truck used the rendered game and the five ahead used ordinary WebSocket drive inputs. The full-route checks are logged separately.

| Clip | Dimensions | Seconds | Audio peak after encode, dB |
| --- | ---: | ---: | ---: |
| Highlights | 1080×1080 | 54.43 | -4.6 |
| Phone controls | 392×852 | 23.93 | -4.3 |
| Design together | 792×852 | 28.37 | -7.8 |
| Workshop | 1600×900 | 26.00 | -1.6 |
| Pier meet | 1600×900 | 19.90 | -2.6 |
| Free cruise | 1280×720 | 31.33 | -7.1 |
| Relay start | 1600×900 | 29.43 | -8.2 |

The showcase also includes three importable PNG truck cards, Windows captures, route evidence, the model inventory and machine-readable test receipts. Signature material, codes, raw frame directories and WebView profiles are excluded. The clients used generated callsigns.

## How to repeat

From a clean source directory, follow [README](../README.md) to install locked dependencies and build. Standard checks require Node 24 and include local protocol tests. Rendered checks also require installed Edge with WebGL 2. Install the matching Playwright WebKit browser in an isolated test environment if you want to run the WebKit checks. Supply OpenSSL 3+ for the disposable secure-loopback fixture and FFmpeg with H.264 and AAC encoding for recordings. Test binaries are outside the game. Do not run performance checks simultaneously with other render jobs.

```powershell
npm.cmd test
$env:SY_OUTPUT = Join-Path $PWD 'qa-output\candidate-check'
node scripts/verify.mjs core player layouts social cards models
node scripts/verify.mjs fullgrid
node scripts/verify.mjs performance cedar beacon mill
node scripts/verify.mjs repeat
node scripts/verify.mjs recordings cruise highlights
```

Set `PLAYWRIGHT_BROWSERS_PATH` if the test browsers are in a private location. `OPENSSL_BINARY` and `FFMPEG_BINARY` override the fixture tool paths. A fresh output folder keeps screenshots and timing receipts distinct. The verification script checks the offline build digest before and after each command and stops on failure. The application’s player code contains no remote test bridge.

For a Windows build, package with `scripts/windows.ps1 -Archive` using the SDK and Node paths described in the build guide. Run the following from PowerShell with port 47321 available and no other Switchyard instance running.

```powershell
.\scripts\verify-win.ps1 -FromArchive
```

The verification tool runs the real EXE offscreen under two dedicated test profiles. It appends `native-verification\verify.log` under a new verification folder. It does not use the normal player’s profile. `--verify-pair` opens a second view for a local guest. `--verify-reload` tests that the first profile survived the restart. A real person still needs to judge OS-level download dialogs, physical input feel, display scaling and multi-monitor behavior.

For maintainers of the Git checkout, `scripts/package.ps1` builds fresh local handoff files from the verified output and a clean source tree. Supply `-Reports` with that run’s absolute output path and `-Package` with the verification folder name printed by the Windows check. Run `node test/showcase.mjs` against the generated showcase folder or an extracted copy. The standalone `Switchyard-Guide.html` combines these four documents and a game capture without a web server. `.\scripts\verify-source.ps1 -Archive <absolute-source-zip-path> -OfflineInstall` installs the locked packages from a primed cache in an isolated extraction, rebuilds all 21 player files, compares every byte with the original build and runs the 34 core tests. Omit the offline option when an authorized package download is needed. These steps stay local.

## Still unverified

- **A real phone.** Test a low-memory Android device and a recent iPhone or iPad. Try portrait, landscape, notches, soft keyboard, app switching, notification interruption, sound unlock, gallery import and the native share sheet. The Windows WebKit port only provides a browser compatibility check.
- **Sustained mobile performance.** Measure thermals, battery, tactile response and frame times after at least 20 minutes with a full private crew. Check Eco and the 30 fps target. The PC measurements do not predict these results.
- **Remote friends.** Use a separately approved secure endpoint with durable account and moderation decisions. Test two networks, cellular handoffs, host loss and reconnection. No internet or LAN session was attempted. Guests are device identities with temporary moderation receipts.
- **Packaging and stores.** No signed Windows installer, Android package, signed iOS build, storefront upload, console SDK build or certification was attempted. The offline HTML needs a browser that runs local JS and WebGL 2. File previews and embedded chat viewers may prohibit this.
- **Accessibility.** Test with real controller hardware, screen readers and players who use larger text or reduced motion. Visual steering remains central to the driving mode.
