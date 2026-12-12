# Truck App

The truck customization game by KoiFlame Studios LLC. It lives in `godot-game/` and runs in Godot 4.5. Pick a fictional truck, paint it, bolt on parts, and earn the rest on a short trail. The store is a test register: it never charges a card.

The trucks are original meshes built in Blender and exported as glTF. They are not based on a real brand. Names, badges, and grilles are invented.

## Run it

Install Godot **4.5.x** (this project was checked with 4.5.2). Open `godot-game/project.godot` and press F5.

```bash
godot --path godot-game --rendering-method mobile
```

The project file already asks for the Mobile renderer. Pass the flag on the command line as well. Drag to orbit the truck. Pinch, or the mouse wheel, zooms. The bottom bar is Garage, Play, Lot, and Store.

Headless import and a logic check:

```bash
godot --headless --path godot-game --import
godot --headless --path godot-game -- --self-check
```

`SELF_CHECK_OK` means the trucks assemble, the mounts sit on the body, the trail steps, and the test register refuses anything that is not the mock.

Progress is `user://truck_bay.json`. The store can reset it. Play, export, billing, and livery are written up in `godot-game/README.md`.

## Play it in a browser

GitHub Pages hosts the Godot web build. The workflow is `.github/workflows/pages.yml`. After this project is on GitHub as `CarlsonMichael6453/truck-app`:

1. On the repo page, open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and run **Deploy GitHub Pages** once if it did not start on its own.

The site address is:

`https://carlsonmichael6453.github.io/truck-app/`

`https://carlsonmichael6453.github.io/truck-app/godot/` redirects there. The pack is uploaded once.

The web export uses the Compatibility renderer with threads off, so GitHub Pages does not need cross-origin isolation headers. The first visit compiles the WebAssembly module, which on Safari can take a few seconds. Sound starts after the first tap. Portrait and landscape both lay out.

GitHub only serves Pages from a private repository on a paid plan. On the free plan, Pages publishes from a public repository.

Export a local copy the same way the workflow does:

```bash
mkdir -p godot-game/build/web
godot --headless --path godot-game --export-release Web godot-game/build/web/index.html
```

`godot-game/build/` is gitignored. Serve that folder as a directory so `index.wasm` and `index.pck` sit beside `index.html`.

## How to play

- **Garage.** Drag to orbit, pinch or scroll to zoom. Paint and finish are free. Parts have a rarity and a price in coins and in Cores.
- **Play.** Switchback is open immediately. More trails open as you finish runs. Tap the left or right half of the screen to change lanes (arrow keys or A and D on a keyboard). Coins, a clean finish, and distance fill quests.
- **Lot.** A night parking meetup. Drive in, honk, and show the build. It does not spend coins. If the socket is down, the garage still opens.
- **Store.** Test mode. Core packs and named kits. Confirming a purchase writes a local receipt and adds the parts. Nothing is sent to Apple or Google.

Every part in a kit also has a coin price in the garage. There are no paid loot boxes.

## Trucks

Fifteen fictional trucks are in the bay. The meshes are `godot-game/models/trucks/<id>.glb`. Swappable wheels, tires, bumpers, lights, exhaust, and spoilers are `godot-game/models/parts/`. Prices and names are `godot-game/scripts/catalog.gd`.

## Rebuild the meshes

Blender 4.5 LTS is required.

```bash
blender --background --python godot-game/art/blender/build_fleet.py
blender --background --python godot-game/art/blender/build_fleet.py -- ridgehaul-summit
blender --background --python godot-game/art/blender/heroes/build_heroes.py
```

That writes `godot-game/models/trucks/<id>.glb`. The hero script writes `ridgehaul-crest.glb` and `fieldstone-ledger.glb`.

`tools/build_trucks.py` is the older generator. The Godot mesh scripts still follow its axis convention (Y-up, +Z forward, wheel axle along +X). Running it recreates the retired web meshes under `src/assets/models`. It does not update the game.

## Store

`godot-game/scripts/payments.gd` is the only billing door. The default provider is `test`: the dialog waits, then returns a fake transaction id. `storekit` and `play` fail closed when the store plugin is missing. Digital goods on iOS go through StoreKit. Do not point consumable goods at a card form.
