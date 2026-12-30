# Handoff: server, networking and test pass

For Michael and Kiko first, then a section for Astra. Written at the end of the pass on branch `claude/bold-cannon-2apjfl`, which starts from `main` at `98b0a35`. Nothing was merged or deployed, repository visibility was not changed, and `godot-game/` and the Pages workflow are untouched.

## What changed, in one page

**Release blockers, all fixed with regression tests**

- The host always sees and can manage every seat. A guest who blocks the host leaves that host's meet; a host change applies the same rule.
- Removing a guest retires the invite code, so a fresh browser profile with the old code stays out.
- Reports are kept on disk with stable device handles and context, and `node server/admin.mjs` reads them, resolves them and can refuse a device.
- New connections, sockets, file requests, rooms, reports and new clubhouses are budgeted per visitor.
- Driving uses the server's acknowledgements. Online steering now answers exactly like solo at 100 to 300 ms, and a stalled connection no longer pulls the truck back.
- Reconnecting is forgiving: a phone that changes network is back in seconds instead of being dropped to solo, seats are held three minutes, a dropped host hands over after 45 seconds.

**New shared logic, no screens yet**

- Permanent crew clubhouses, convoy formation with radio layers, the convoy chord, Build-Off and Secret Santa. See [CLUB.md](CLUB.md).

**Tests and CI**

- 135 core tests (34 before), about 13 seconds, deterministic. A virtual-clock harness runs the real server and the real client transport through simulated latency, stalls, drops and restarts.
- Recorded physics and network fixtures that must be changed on purpose.
- A message fuzz: fourteen simulated players send the real server a long seeded stream of plausible, misplaced and malformed messages while they are removed, drop and return, and after every stretch the server's books have to balance.
- A separate GitHub workflow runs them on every push under `switchyard/`. It cannot deploy.

**Two more looks before hand-over**

- The branch was reviewed twice by a reviewer who had not seen it built, and fuzzed in between. The first review and the fuzz found eleven problems and the second review seventeen more, most of them small. Two re-checks of the fixes found six more, one of them a mistake in a fix of mine that would have let two addresses take every meet on the server. All were in code this pass had added, mainly the clubhouse, report and limit rules, and none in the driving or reconnect work. They are fixed with regression tests, except two that are deliberate and written down as risks. The list is in [SECURITY.md](SECURITY.md#what-two-further-reviews-of-this-branch-found).

**Documents**

- [SECURITY.md](SECURITY.md): who can do what, what is stored, what is still risky, and seven decisions that are Michael's.
- [QA-SERVER.md](QA-SERVER.md): what was verified, how to repeat it, and what still needs phones and two networks.
- [NETWORK.md](NETWORK.md): rewritten for the new behaviour and the operator's settings.
- [PLAN.md](PLAN.md): convoy chord, long haul, spotter and winch, tailgate potluck, for the conversation with Kiko.

## Remaining blockers

In the order I would clear them.

1. **The rendered suites have not been run on this branch.** They need Edge with a GPU and the Windows toolchain. Until `scripts/verify.mjs` passes on the PC and the Windows package is rebuilt, this is not a candidate. Commands are in [QA-SERVER.md](QA-SERVER.md#re-run-on-the-pc).
2. **No real phone or second network has touched any of this.** The list of nine checks is in [QA-SERVER.md](QA-SERVER.md#still-needs-real-phones-and-separate-networks). The numbers say steering matches solo; nobody has felt it.
3. **Nobody is assigned to read reports,** and the audience (in particular whether children are in it) is undecided. These gate any meet between people who do not already know each other. See [SECURITY.md](SECURITY.md#decisions-for-michael).
4. **The public repository** still holds the original game's database address and keys and has no license file. Michael's call.
5. **The new features have no screens.** Clubhouses can be used today through an operator-made code typed into the existing Join box; the rest waits on Astra.
6. **Three clubhouse choices want confirming.** A keeper or the founder arriving at a full clubhouse meet takes the newest guest's seat, because otherwise filling a meet was a way to shut a founder out of their own clubhouse. Removing someone "for the evening" really is only for the evening. And only members see who else is on the roster. Each was the safe choice rather than an agreed one; the alternatives are in [PLAN.md](PLAN.md#decisions-on-what-is-already-built).
7. **Not done from the review:** building collision is still a grid of circles; a meet still ends on a server restart; a relay gate still counts for the fastest driver alone; garages are still saved only in the browser; there is still no error reporting. Each is described in [PLAN.md](PLAN.md#also-found-not-yet-done) or [SECURITY.md](SECURITY.md#remaining-risks).

## For Astra

Yours: art, interface, world visuals and vehicle polish. Mine was server, shared logic and tests. I kept out of your files except where the network path or a truthful sentence required it; every touch is listed here so nothing surprises you.

### What I changed in `client/`

| File | Change |
| --- | --- |
| `client/room.mjs` | Rewritten transport. Same public surface as before (`active`, `host`, `me`, `now`, `send`, `publish`, `commit`, `privacy`, `start`, `leave`, `slots`, `room`, `saved`) plus `input`, `tick`, `pump`, `correct`, `nudge`, `reportDays`, `grace`, and the latest `club`, `activity` and `convoy`. Browser globals are gathered in one `browser()` object so the same class runs in tests. Its message list gained `limit`, `suspended`, `activity`, `fault` and `bumped`. |
| `client/main.mjs` | Four small edits. `soloTick` calls `room.input`, `room.tick` and `room.pump` when online instead of driving and sending itself. The `snap` handler calls `room.correct` and cuts the camera only when it returns `snapped`. `stopForMenu` flushes pending steps before `stop`. The receipt toast says "kept for this server's operator" when it was. `lastReset`, `lastSend`, `lastParked` moved into the room. |
| `client/sheets.mjs` | The report and privacy notes now say what this server really does with a report (`reportKeeping`). One sentence added about blocking the host. |
| `client/actions.mjs` | Two confirmation texts: blocking the host takes you out of the meet; removing a driver replaces the invite code. |

Nothing in `client/art`, the stylesheets, `hud.mjs`, `input.mjs`, `garage.mjs`, `windows/` or `scripts/` was touched. `test/browser.mjs` gained two optional environment variables (`SY_BROWSER`, `SY_READY_MS`) and behaves as before without them.

### Please keep working

- **The four calls in the player loop.** `room.input(u)` before the step loop, `room.tick(v, u, tune, wet)` for each fixed step, `room.pump(v, u)` once after, and `room.correct(v, pose, tune, wet)` on each snapshot. If the loop is restructured, those four in that order are the contract. The truck must not be moved by anything else while online, or the authority and the screen will disagree and the driver will feel a correction.
- **One input per step.** `room.input` rounds controls to thousandths. The value it returns is what must be driven with, because the authority integrates exactly that.
- **`shared/drive.mjs`, `shared/roads.mjs` and truck tuning are now guarded** by `test/fixtures/physics.json`. Any change that moves a truck fails `npm test` with a message telling you to run `node test/tapes.mjs --write`. That is deliberate: do it, and say so in the commit. It also means a change there must ship to the server and the browser together.
- **`fix.snapped`** is true after a teleport, a rejoin or a disagreement over 6 m. Smaller differences are eased inside `this.v` over about a quarter of a second, so the camera needs no special handling.
- **Read `room.club`, `room.activity` and `room.convoy` when drawing; do not keep copies from the messages.** The room empties all three at every `entered`, new or resumed, and the server then sends whichever exist. A phone can be away while an activity ends or a clubhouse is retired, and nothing tells it afterwards, so a copy kept by a screen would go on showing something that is over. The messages are still the moment to redraw.
- **`test/peer.mjs`** gained a fourth argument (socket options) and a `first([...types])` helper. Existing calls are unaffected.

### Small interface fixes waiting for you

These came out of the review or this pass. Each is a few lines and all are in files I left alone.

1. **Leaving a relay by accident.** In `routeAction`, `case 'garage'` asks for confirmation only when `!room.active`. In a meet, controller B, the G key and the garage button leave the road at once and take a rider out of the relay. Dropping `&&!room.active` from that condition, with wording for the relay case, fixes all three. On a controller, B being both "back" in menus and "garage" on the road is the root of it.
2. **Reconnecting can now last three minutes.** The HUD shows a "Reconnecting…" chip and the truck cannot be driven. It needs a way to give up (the Crew sheet has "Cancel connection" but the driver has to find it) and ideally says how long the seat is held: `room.grace` is the number of milliseconds.
3. **A meet about to close.** The authority sends `notice` at ten minutes and one minute; it appears as a toast today. The host needs a button that sends `room.send('extend')`. `room.room.until` is the closing time.
4. **The invite changes when someone is removed.** The roster already carries the new code to the host. A short "new invite code" cue after a removal would stop a host sharing the old one.
5. **"This device cannot join meets on this server."** is the message for a refused device (`suspended`). It appears as a toast; it probably deserves to stay on the Crew sheet.
6. **Reports say whether they were kept.** `receipt.kept`, and `room.reportDays` for the notes. If you redesign that sheet, keep the sentence truthful: it is a privacy disclosure.
7. **Performance readout.** `room.net.stats` has steps sent, steps replayed, corrections eased, cuts, and the worst disagreement in metres. Useful next to the frame counter when testing on phones.

### New features waiting for screens

The rules, the messages and the tests exist. [CLUB.md](CLUB.md) has every message shape. In rough order of effort:

| Feature | What arrives | What it needs from you |
| --- | --- | --- |
| Convoy chord | `room.room.chord`, and `chord` events | Each honking truck sounds its own voice (`voice(slot, root)`, `hertz`) instead of the shared horn; a moment for a full chord |
| Convoy formation | `convoy` events | A formation mark on the HUD; the radio track with a layer per truck in `layers` |
| Convoy formation, state | `room.convoy` | As above; `null` when there is none |
| Clubhouse | `room.club`, and `club` events when it changes | A crew wall in the garage, founder and keeper controls, a "found a clubhouse" action. Members who are away come with the truck they left with; for members who are here `alias` and `build` are `null` and you draw them from `room.room.crew` by `id`. Save `club.door` on the device for "Back to the clubhouse": it never changes and only works for that device. Show `club.code` (the invite, founder and keepers only) as the link to hand out, and say when `club.sealed` is pausing new members. "Join this crew" (`club join`) is only for drivers who were in the meet when it was founded |
| Build-Off | `room.activity`, and `activity` events | Theme and timer, opt-in, the lineup reveal (the indoor lineup already exists), choosing a ribbon, the ribbon reveal. `you.target` can be empty: the driver you were handed stepped out or can no longer be seen |
| Secret Santa | `room.activity`, then ordinary design offers | Who you are designing for, the timer, a reveal gallery from `results`. A workshop gift (`elf`) has no sender and arrives only in `results`, so the gallery needs its own "use this" |

`main.mjs` drops message types it does not know, so each of these is a new `case` in `Player.network` and whatever it drives. None needs a change to the room or the server. Three things need care in the wording. `limit` ("this server has taken as many of those as it allows for now", for a report or a new clubhouse) and `bumped` (a keeper or the founder needed a seat in a full clubhouse meet) are already in the room's message list; say them kindly. And the block confirmation in `client/actions.mjs` tells a host that blocking a driver removes them. In a clubhouse, when that driver is a keeper or the founder and the host is not, it is the host who leaves; the dialog should say so once clubhouses have a screen.

### World and vehicle items from the review

- **Building collision.** `shared/roads.mjs` fills each building with circles of radius 3.8 m on a 5.8 m grid, so solid space sticks out past some walls and leaves gaps in others. Testing against the building's rectangle is the fix. It is shared code and I can do it, but the walls you draw come from the same `structures` list, so it should be agreed with you and done when you are not changing those modules.
- **Long haul needs the map to become a parameter.** That refactor crosses `shared/roads.mjs` and every scenery module that imports it. See [PLAN.md](PLAN.md#2-long-haul). Let's pick a window for it rather than collide.

### Before you build the next candidate

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
npm.cmd test
node scripts/verify.mjs core player layouts social cards models
node scripts/verify.mjs fullgrid
node test/net-browser.mjs
.\scripts\windows.ps1 -WebViewSdk C:\Tools\WebView2 -NodeExe C:\Tools\Node\node.exe -Archive
.\scripts\verify-win.ps1 -FromArchive
```

Then replace the fingerprints at the top of [QA.md](QA.md). If a rendered suite fails in a way that looks like the network path, `test/net-browser.mjs` is the smallest reproduction and `test/harness.mjs` the place to script it.
