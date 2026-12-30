# Switchyard Truck Club

**Private candidate 0.9 · Windows x64 and browser · 15 trucks · up to 6 drivers per meet**

Choose a truck, build it together, then take it down to Pier 06. Every vehicle and part is available from the first minute. The optional routes, photo stamps and personal bests stay out of the way of a free drive.

## Start here

The showcase ZIP includes a local gallery. Extract it and open **START HERE.html** for the solo player, photos, clips and three picture cards you can import. **Switchyard-Guide.html** contains this guide, the changes, privacy notes and QA in one searchable file.

| What you want | What to open |
| --- | --- |
| Solo on any supported WebGL 2 browser | Open `Switchyard-offline.html` directly in a current browser. All game code, sound and fonts are inside it. It has no meet connection. |
| Windows PC | The local handoff folder already has a ready-to-run copy. For another PC, extract the **whole** `Switchyard-Windows-x64.zip` to a writable folder. Start `Switchyard-Windows\Switchyard.exe`. Keep the adjacent DLLs, game and runtime folders together. |
| Two drivers on the same PC | Leave the Windows game open. In a different browser profile go to `http://127.0.0.1:47321/`. Have one driver choose **Crew → Host private meet**, reveal the code and give it to the second driver. On the other screen enter it in Crew and select **Join with code**. |
| Browser and development server | From the source folder use the commands below. Open the address printed on startup. Stop the process with Ctrl+C. |
| Editable 3D art | Unzip the model pack and open a `.glb` in a glTF 2 editor. Use the procedural source under `client/art` to change the geometry. In the game, **Builds → Export 3D model** creates the current setup. |

The Windows program includes Node 24 and uses the installed Edge WebView2 Runtime, the .NET Framework and WebGL 2. It is an unsigned local build. Keep normal security protections enabled. If the EXE is unavailable, use the solo HTML or the source server. The program starts a private listener on 127.0.0.1 only. Run one host on port 47321. Closing the Windows window stops its server and ends any rooms on it. A copy of the URL on a different computer points back to that computer.

### Phones

The interface adapts to portrait and landscape. Drag the truck, pinch to zoom, swipe the workshop categories sideways, and scroll the parts below them. In Cruise, slide the steering strip with one thumb and hold Gas with the other. Stop first and keep holding Brake to reverse. Try **Settings → Graphics → Eco** and the 30 fps limit for lower power use. Under controls, adjust sensitivity, use steering assist or swap pedals to the left.

The standalone HTML requires a browser that runs local JavaScript and WebGL 2. File preview panes can show a blank screen or a noninteractive document. File storage behavior varies. Export a JSON copy of a favorite setup before clearing data or moving the file.

For a tethered developer test on an authorized Android phone, run the Windows game or source server. Chrome DevTools can forward **device port 47321** over USB to **127.0.0.1:47321** on the computer. With the device connected to that trusted development machine, use `http://127.0.0.1:47321/` in phone Chrome. The exact numeric address matters for origin checks. Remove the forwarding rule and turn off USB debugging when done. This route has not been tested on physical hardware. [Chrome USB port forwarding guide](https://developer.chrome.com/docs/devtools/remote-debugging/local-server)

For an iPhone or a separate wireless device, the web build needs an approved, reachable HTTPS origin. Safari can then open it from the Home Screen. The app shell caches after initial secure loading. Multiplayer still requires the server. This project includes no signed native iOS or Android package, public endpoint or active deployment. Native iOS work would need an Apple project, devices and signing/provisioning. [Apple web app guide](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27) · [Apple provisioning](https://developer.apple.com/help/account/provisioning-profiles/create-a-development-provisioning-profile)

## A first drive with friends

1. Tap **Crest** or the current model name. Browse the factory photos. A dot on each card shows that model's saved color. Drag to orbit and use the camera menu for the grille, wheels, bed or cabin.
2. Change a paint finish, pick a rim and tread, then use **Stance → Flex front axle**. Try the seat view, fit lights, move a door graphic and save a named preset. The factory compare button is temporary. Undo returns to the previous edit.
3. From **Crew**, start an invite-only meet. The host can copy a code or link. A link prefills an invitation. The recipient always chooses Join. Use separate browser profiles so each player has an independent device identity.
4. In the same garage, choose another driver. Watch their setup live or tap **Design for this driver** to work on a private copy. Tap **Offer design**. The owner opens Crew, previews the suggestion and chooses **Use build** or dismisses it. An accepted design can be undone. Offers expire after 90 seconds.
5. Signal **Meet at the pier**. Each driver can choose **Park at pier**, then **Group photo**. The indoor lineup arranges present trucks for the picture. Outdoors the camera fits actual trucks within 33 metres. Use the shutter and save the PNG if you want to keep it.
6. The host can pin a destination and set time and weather. Each driver can follow a friend's compass marker or simply cruise. The host can also start an optional relay. Guests choose whether to join. Any participating truck can clear the next gate. Late arrivals slot in behind the previous gate. A relay never replaces a solo best.

| Route | Distance | Gates | Character |
| --- | ---: | ---: | --- |
| Mill circuit | 0.87 km | 14 | First crossing and a quick return through town |
| Beacon drive | 1.20 km | 17 | Lighthouse, shore and market |
| Cedar pass | 2.73 km | 43 | Ridge climbs, bends and long descents |

Explore **Pier 06**, **Redspan**, **Beacon Point**, **Cedar Ridge**, **Salt Market** and **Mill Pond** to collect six local photo stamps. Travel from Map is available outside a live run. There is no currency, energy timer, entry fee or real-money store.

## Controls

| Action | Keyboard / mouse | Standard gamepad |
| --- | --- | --- |
| Drive, brake and reverse | W / S or up / down | Right / left trigger |
| Steer | A / D or left / right | Left stick |
| Handbrake | Space or Shift | A |
| Orbit and zoom | Drag, wheel or Z / X | Right stick to look |
| Leave garage / return | Enter / G | Start in garage / B on road |
| Switch camera, look back | C, hold B | Y on road, hold left stick button |
| Map, pause or go back | M, P or Esc | View, Start or B |
| Crew and signals | J / Q | Left bumper for signals on road |
| Lights, horn | F / H | Right bumper / X on road |
| Rev or drop tailgate in garage | E / T | Select the matching tool |
| Recover, reset camera | R / Home | Right stick button on road |
| Previous or next truck | [ or ] | Bumpers in garage |
| Photo mode | V | Y in garage or choose Photo in Pause |
| Navigate menus | Tab, Enter, Esc | D-pad, A, B |

Cameras include Chase, Low chase, Cockpit and Hood. In the cockpit the instrument cluster, route display, steering wheel and rain wipers move with the drive. Rear mirrors use a second camera only when visible on eligible graphics settings. **Settings** includes larger text, contrast, reduced motion, touch controls, hide names, Quiet crew, sound mixer, units, replayable tips and a performance readout.

## Trade a truck without a server

From **Garage → Builds**, choose **Make a build card**. Download the PNG or use **Share image** when the device offers it. The picture contains your truck and the visible strip along its lower edge carries all 36 setup fields. It omits crew members, callsigns, saved names, invites and account details. Nothing is sent by the game automatically.

On another device, use **Builds → Import** and select the complete PNG. The recipient gets a 3D preview and can choose **Use build**, cancel or undo an accepted setup. A card cannot connect you to a meet. Keep the aspect ratio and bottom strip intact. Some smaller JPEG copies work. If a messaging app crops it or changes the format, send the original as a file or use the JSON copy. Import accepts still PNG and JPEG cards up to 8 MiB and 2,160 pixels wide. It reads local image data without camera access.

## Keeping your builds

The candidate owns a separate browser profile and never searches for the original game's saves. In Windows the profile is under `%LOCALAPPDATA%\KoiFlame\Switchyard Candidate\WebView`. Browser saves are specific to a profile and origin. Stick to one player window per profile.

- Each model remembers the most recent setup. **Builds** has 16 named preset slots. The last 50 edits are undoable in the current session.
- Changes save to alternating, validated storage slots. A damaged newest slot falls back to the previous one. Full, blocked or unavailable storage can leave a session temporary. Keep a JSON copy.
- Use **Builds → Export** for an individual build. Import the JSON in a different profile to bring that setup across. GLB files open in art tools. Keep the JSON or a picture card to restore a setup. Photo counters and album stamps persist locally. To keep an actual picture, save the PNG.
- **Classic import** reads a copy of `truck_bay.json` selected by the player. It converts the selected model, known paint, finish, wheel, tire, bumper, exhaust, lamp and lift IDs. Unsupported options take factory defaults. Wallets, purchases, accounts, inventory and other loadouts are excluded. The old file is never written.
- No owner keys, invite codes, friend lists or location history are included in a build export. Blocking and muting are device-guest controls. A report returns a receipt; on this PC it is held in memory for an hour, and on an operator-run server with a data folder it is kept for the operator. No staffed moderation is operating. See [Network and privacy](docs/NETWORK.md), and `docs/SECURITY.md` in the source for access boundaries and remaining risks.

## Build and test

Use 64-bit Node 24.12 or later. This candidate was built with the portable Node 24.24.0 distribution. Package versions are locked. A source ZIP extracted without the Godot tree contains all required media.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
npm.cmd test
npm.cmd start
```

- `npm test` runs the 133 core tests in about thirteen seconds: the 0.9 regressions plus moderation, reconnect, input reconciliation, club rules, the recorded fixtures and a short message fuzz. `SY_FUZZ=200 node --test test/fuzz.test.mjs` runs the fuzz over 200 more seeds. `npm run netcheck` prints the measured before-and-after figures for the network path. `npm run fixtures` shows what the recorded drives produce; `node test/tapes.mjs --write` accepts a deliberate change to the driving model. `npm run net` drives two rendered players over the network path (`SY_BROWSER` names a Chromium binary other than Edge). GitHub runs `npm test` on every push under `switchyard/`.
- `dist/web` contains the mobile web shell. `dist/Switchyard-offline.html` is a self-contained solo build. `npm start` binds to loopback. For a disposable port, run `node server/start.mjs --isolated`. A different port has its own browser storage.
- `npm run previews` regenerates the 27 factory and rim WebP cards with installed Edge. Rebuild to include changes. This optional authoring command replaces only the candidate's catalog images. `scripts/collect.mjs` is only for deliberately reimporting the fictional catalog, CC0 samples and fonts from the neighboring `godot-game` tree. It is unnecessary for normal builds.
- `npm run models` uses the Builds panel in the compiled offline game, writes `dist/Switchyard-Models` and checks the files with the Khronos glTF Validator. See [test instructions and results](docs/QA.md) for UI, networking and performance runs.
- Windows requires the 64-bit .NET Framework compiler, a portable Node x64 folder containing its license and the unpacked Microsoft.Web.WebView2 NuGet SDK. The tested version was 1.0.4402.50. Use a clean build folder. The packaging script refuses to replace an existing ZIP. [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4402.50) · [Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)

```powershell
.\scripts\windows.ps1 -WebViewSdk C:\Tools\WebView2 -NodeExe C:\Tools\Node\node.exe -Archive
```

## Where to edit

| Area | Source |
| --- | --- |
| Player loop and controls | `client/main.mjs`, `client/input.mjs`, `client/actions.mjs` |
| Workshop, menus and touch layout | `client/garage.mjs`, `client/hud.mjs`, `client/tags.mjs`, `client/sheets.mjs`, `client/*.css` |
| Trucks | `client/art/truck.mjs`, `shell.mjs`, `trim.mjs`, `wheels.mjs`, `graphics.mjs` and `cabin.mjs` in the same folder |
| Lighting and coast | `client/art/light.mjs`, `workshop.mjs`, `cruise.mjs`, `coast.mjs`, `harbor.mjs`, `city.mjs`, `frontage.mjs` |
| Vehicle tuning, surfaces and routes | `shared/catalog.mjs`, `shared/drive.mjs`, `shared/roads.mjs` |
| Rooms and guest access | `shared/wire.mjs`, `server/club.mjs`, `server/start.mjs`, `client/room.mjs`, `client/crew.mjs`, `client/design.mjs` |
| Prediction and input stream | `shared/predict.mjs`, `client/room.mjs` (`input`, `tick`, `pump`, `correct`), `server/club.mjs` (`consume`) |
| Limits, reports, deny list, operator tool | `server/limits.mjs`, `server/store.mjs`, `server/admin.mjs` |
| Clubhouses, convoy, Build-Off, Secret Santa (rules only) | `shared/clubhouse.mjs`, `shared/convoy.mjs`, `shared/activities.mjs`, `docs/CLUB.md` |
| Network fixtures and measurements | `test/harness.mjs`, `test/tapes.mjs`, `test/fixtures/`, `test/netcheck.mjs`, `test/net-browser.mjs` |
| Save, sound and exports | `client/save.mjs`, `client/audio.mjs`, `client/photo.mjs`, `client/card.mjs`, `shared/card-code.mjs`, `client/export.mjs` |
| Windows entry point | `windows/Player.cs`, `windows/app.manifest`, `scripts/windows.ps1` |

### Art, sound and future platforms

The truck names and physical specifications originate in the existing fictional KoiFlame catalog. New geometry, scenery, shaders, livery art and thumbnail sources live here. No real manufacturers, third-party vehicle packs or licensed songs were added. The eight inherited original synthesized vehicle samples are CC0. The source generator and its original catalog credits are in `media/audio`. The shipped subset is listed in `shared/app-shell.mjs`. Wind, rain and UI tones are synthesized in Web Audio. Anton and Figtree use the included SIL Open Font License. The web notices and Windows licenses cover runtime dependencies. The source and artwork remain a private project. No new public release license is granted here.

The shared simulation and bounded wire schema have no DOM or WebGL dependencies. A future console port could preserve tuning, saved-build schema and messages behind native renderer, input and platform-account adapters. The present client still relies on browser APIs. Console controller certification, entitlement checks, approved backend infrastructure, suspend/resume policies and platform-specific testing are separate work.

### Running a server for more than one PC

Nothing here deploys anything. An operator who has decided to run a private pilot sets, on the server machine:

| Variable | Purpose |
| --- | --- |
| `SWITCHYARD_ORIGIN` | The exact HTTPS origin the TLS proxy serves, for example `https://club.example` |
| `SWITCHYARD_VISITOR_HEADER` | The one header that proxy sets to each visitor's address, for example `x-real-ip`. Without it every visitor shares one allowance |
| `SWITCHYARD_DATA` | A folder for reports, the device deny list and clubhouses. Without it nothing is written |
| `SWITCHYARD_REPORT_NETWORK=1` | Optional: add a hashed network identifier to reports. Off by default |

`node server/admin.mjs` reads reports, refuses a device and manages clubhouses from that machine's shell. The Windows player ignores all four variables. See [network and privacy](docs/NETWORK.md), and the list of what to decide first in `docs/SECURITY.md`.

Read [what changed](CHANGELOG.md), [network and privacy](docs/NETWORK.md), and the [0.9 verification record](docs/QA.md). The source also holds five working documents from the server pass: `docs/SECURITY.md` (access boundaries and remaining risks), `docs/QA-SERVER.md` (what that pass verified), `docs/CLUB.md` (club features), `docs/PLAN.md` (ideas to plan) and `docs/HANDOFF.md`.
