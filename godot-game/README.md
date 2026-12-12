# Truck App for Godot

A portrait-and-landscape Godot 4.5 game for phones. This folder is the truck customization game. Trucks, parts, paints, trails, quests, and the test register live here. Every name is fictional.

The phone renderer is **Mobile** (Godot 4.5.2, the same editor line as `engine-demos/godot` on the engine-demo branch). Clearcoat, chrome, rubber, and a reflection probe stay on. Screen-space reflections stay off. Godot 4.5 only allows SSAO on Forward+. Mobile and the web Compatibility build use a soft contact blob under the truck instead. The windshield uses `shaders/windshield.gdshader`, which ignores the key light and caps its brightness.

The company line on screen is KoiFlame Studios. The bundle id is still `com.omnipresentgames.truckapp`.

Fifteen fictional trucks are in the bay, each with its own mass, travel, and grip. Ridgehaul Crest and Fieldstone Ledger are the hand-shaped bodies; the Summit and the Quarry stay beside them. Beds are hollow (floor, inner walls, wheel-well humps, a tailgate). A first launch shows a KoiFlame splash, a title screen whose button resumes Web Audio, and a skippable tutorial that is saved. Keyboard, mouse, touch, and gamepad share one InputMap. Audio buses are Master, Music, SFX, and UI.

## Open and run

Install Godot **4.5.x** (this project was checked with 4.5.2). Open `godot-game/project.godot` and press F5.

```bash
godot --path godot-game --rendering-method mobile
```

The project file already asks for the Mobile renderer. Pass the flag on the command line as well. A plain `godot --path` launch on this 4.5.2 build came up in Forward+ unless the flag was set. The editor's Play button follows the project setting.

Drag to orbit the turntable. Pinch, or the mouse wheel, zooms. Lists (parts, paint, trucks, the store, quests, trails) scroll by dragging a finger anywhere on them, including on a button or card. A short tap still presses. A drag in a list does not orbit the truck, and a drag on the truck does not scroll the list. The bottom bar is Garage, Play, Lot, and Store. Lot is a night parking meetup: drive in, honk, and show the build to other drivers over Supabase Realtime. It does not spend coins. If the socket is down the garage still opens and the lot says it is unavailable. Switchback is open immediately. Gulch opens after one finish. On a trail, a short 3-2-1 count starts the run. Tap the left or right half of the screen, swipe left or right, or press A and D to change lanes. Three hits ends the run. **Pause** (or Esc, P, Space) stops the run, and leaving the app or the browser tab pauses it on its own. The pause card can pull off and bank the coins so far.

Sound is synthesized in `scripts/sfx.gd`, so there are no audio files: coin, hit, mud, boost, lane change, countdown, finish, and an engine note that rises with speed. It is on by default and toggles from the trail board or the pause card. A browser keeps audio silent until the first tap.

Progress is `user://truck_bay.json` (on a phone that is the app sandbox, on desktop it is Godot's user data folder). The store can reset it.

Headless import and a logic check:

```bash
godot --headless --path godot-game --import
godot --headless --path godot-game -- --self-check
godot --headless --path godot-game --quit-after 90
```

`SELF_CHECK_OK` means the trucks assemble, every swappable mount and the mirrors, lamps, snorkel, and wheels sit within about 2 cm of the body, the glass shader is on the windshield, the trail steps, and the test register refuses anything that is not the mock.

Frames for the bay, a customized truck, the store, and a trail:

```bash
godot-game/tools/render_shots.sh --xvfb
```

`GODOT` overrides the binary. Output defaults to `/opt/cursor/artifacts`.

## What you can change

Paint and finish are free. Gloss, metallic, matte, and satin are clearcoat `StandardMaterial3D`. Pearl adds a rim so it reads without a second shader. Parts, prices, rarities, and blurbs live in `scripts/catalog.gd`, including the four sleek rims: Aero Lattice, Vector Blade, Split Dish, and Monoblock.

The Godot bodies are rebuilt from `godot-game/art/blender/` (Blender 4.5 LTS). One script per truck lives in `trucks/`, and `lib_geom.py` / `lib_truck.py` are the shared mesh helpers. Panels are quad grids with a bevel or one subdivision level applied, plus weighted normals and vertex-color cavity shading so the Compatibility renderer still has contact darkening.

```bash
blender --background --python godot-game/art/blender/build_fleet.py
blender --background --python godot-game/art/blender/build_fleet.py -- ridgehaul-summit
blender --background --python godot-game/art/blender/heroes/build_heroes.py
```

The hero script writes `ridgehaul-crest.glb` and `fieldstone-ledger.glb`. Those two sit beside the generated Summit and Quarry and use the same wheelbase, track, and bolt-on sockets.

That writes `godot-game/models/trucks/<id>.glb`. Swappable wheels, tires, bumpers, lights, exhaust, and spoilers stay in `godot-game/models/parts/`. Anchors are empties named `anchor_bumper_front` and the same set the bay already uses. Vehicle sounds are synthesized by `godot-game/assets/audio/synthesize.py` and credited in `assets/audio/CREDITS.md`.

## Store

The store is a **test register**. Confirming a purchase writes a local receipt and adds coins, Cores, or a fixed kit. Nothing is sent to Apple or Google. There are no paid loot boxes. Every kit part still has a coin price in the garage.

`scripts/payments.gd` is the only billing door. `ProjectSettings` `truck/billing/provider`:

| Value | What it does |
| --- | --- |
| `test` | Default. `Billing.Mock` waits in the dialog, then returns `test_<product>_<n>`. |
| `storekit` | Looks for the Godot iOS singleton `InAppStore`. If the plugin is missing, or present but not connected, the purchase fails and nothing is granted. |
| `play` | Looks for `GodotGooglePlayBilling`. Same fail-closed rule. |

The hook methods `StoreKit.integration_notes` and `PlayBilling.integration_notes` name the calls to add when a sandbox build should talk to the stores for real: product info, purchase, consume for coin packs and Core packs, acknowledge for kits, restore for kits only. Do not point consumable goods at a card form. Digital goods on iOS go through StoreKit.

## Export for iPhone and Android

Presets live in `export_presets.cfg`. The bundle id and the Android package are `com.omnipresentgames.truckapp`. No keystore, provisioning profile, or password is in the repo. `package/signed` is false until you add your own keystore locally and do not commit it.

Godot 4.5.2 export templates have to be installed (`Editor → Manage Export Templates`, or the 4.5.2 `.tpz`).

iPhone (needs a Mac, Xcode, and an Apple developer account):

1. Open the project in Godot on the Mac.
2. **Project → Export → iOS**. Leave the team id and profiles empty until you fill in the ones from your account. Do not commit them.
3. Export an Xcode project. Open it in Xcode, set the signing team, and run on a device.
4. The game rotates with the phone (`sensor` orientation). Portrait and landscape both lay out the bay.

Android:

1. Install a JDK and the Android SDK (Godot's export dialog has the paths).
2. **Project → Export → Android**. Arm64 only. Debug export runs without a release keystore.
3. For a Play upload, create a keystore on your machine, set it in the preset locally, and keep the file out of git. The `.gitignore` already ignores `*.keystore` and `*.jks`.

The GitHub Pages workflow exports this project and publishes it at the site root:

`https://carlsonmichael6453.github.io/truck-app/`

`https://carlsonmichael6453.github.io/truck-app/godot/` redirects there. The pack is uploaded once.

Godot's web export cannot run the Mobile renderer, so `rendering/renderer/rendering_method.web` is Compatibility. The Web preset in `export_presets.cfg` sets `variant/thread_support=false` (no COOP/COEP headers, which GitHub Pages cannot send, and which iOS Safari needs for threads). `html/canvas_resize_policy` is Adaptive, and `web/shell.html` keeps the canvas full-screen, blocks page pinch-zoom, and caps `devicePixelRatio` at 2 so an iPhone does not allocate a 3x buffer. Textures stay uncompressed: S3TC does not work in iOS Safari.

Compatibility has no clearcoat and no glow. On that renderer the bay raises the studio exposure and ambient, and paint uses a tighter roughness plus a short rim so the finish still reads. The phone build is unchanged and is the one that matches the Mobile screenshots.

```bash
mkdir -p godot-game/build/web
godot --headless --path godot-game --export-release Web godot-game/build/web/index.html
```

`godot-game/build/` is gitignored. A local server has to serve the folder as a directory so `index.wasm` and `index.pck` sit beside `index.html`. The shell adds a `<base>` for that directory, including when the URL has no trailing slash.

## Performance

One truck, one directional shadow, one reflection probe updated once, MSAA 2x, glow with a high threshold. The trail turns glow off and uses a short fog. VRAM compression is off so the small studio textures stay simple; turn on `rendering/textures/vram_compression/import_etc2_astc` before a store build if you want ETC2/ASTC.

## Fonts

Oswald, Figtree, and Anton are under the SIL Open Font License. See `fonts/OFL.txt` and `fonts/COPYRIGHT.txt`. Racing numbers, names, and windshield banners use those three. The company line on screen is KoiFlame Studios LLC.

## Livery

The Livery tab stacks stripes, wraps, decals, and text, up to 12 layers. Colors and finish are per layer. Official KoiFlame decals are the only koi art, loaded from `assets/livery/decals/`, and they do not take a tint. The body shader samples one atlas, so the same stack works on the Mobile renderer and the Compatibility web export, and crash dents drag the graphic with the panel.
