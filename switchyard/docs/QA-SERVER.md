# Server, networking and test pass · Verification record

This records what was checked for the pass that followed candidate 0.9 (`main` at `98b0a35`), where it ran, and what it does not show. The 0.9 record for the Windows package, art and interface is [QA.md](QA.md) and is unchanged apart from a note about its fingerprints.

## Where this ran

One Linux x64 cloud container, Node 24.24.0, and GitHub's hosted Linux runner for the same core tests. No Windows machine, no phone, no GPU and no connection between two networks was available.

- **Core tests** use real WebSockets on loopback or the virtual clock described below.
- **The rendered check** used Chromium 1243 with software WebGL (SwiftShader), where the game manages 2 to 10 frames a second. That is slow enough to be a different stress from a real device, not a stand-in for one.
- **The 0.9 rendered suites** (`scripts/verify.mjs` groups `player`, `layouts`, `social`, `fullgrid`, `cards`, `models`, `performance`, the route tours and the Windows checks) were **not run**. They need Edge with a GPU and the Windows toolchain. They must be re-run on the PC before this branch is treated as a candidate: see [what to re-run](#re-run-on-the-pc).

## How to repeat it

```bash
cd switchyard
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test              # 135 core tests, about 13 seconds
SY_FUZZ=200 node --test test/fuzz.test.mjs    # the message fuzz over 200 more seeds, about 2 minutes
npm run netcheck      # the before and after figures below, about a second
npm run fixtures      # what the recorded fixtures produce with the current code
SY_BROWSER=/path/to/chromium npm run net    # two rendered players; omit SY_BROWSER to use Edge
```

`test/old-client.mjs` runs an earlier release's client against this server; its header says how.

`npm test` is what CI runs on every push that touches `switchyard/`. Everything except `npm run net` is deterministic: the same code prints the same numbers on any machine. On the virtual clock that includes the server's own ids, codes and draws, which come from the test's seed, so a failing fuzz seed replays exactly.

## The virtual clock

`test/harness.mjs` joins the real authority (`server/club.mjs`) to the real client transport (`client/room.mjs` with `shared/predict.mjs`) through a simulated network on one virtual clock. Latency, jitter, in-order delivery, one-way stalls, silent path death, clean drops, a vanished device and a server restart are scripted to the millisecond, and a run of several minutes takes a fraction of a second. Only the device-key handshake uses real asynchronous work; virtual time stands still for it.

The headless driver runs the same four calls the player loop makes each frame (`room.input`, `room.tick`, `room.pump`, `room.correct`), so the reconnect, prediction and pacing code under test is the shipped code. What it leaves out is everything with a screen: rendering, camera, touch, sound.

A "0.9 path" figure below is the same client kept to wire v3 (one control per packet, ease toward the authority's delayed pose) against the same authority, which still serves it. Each comparison is therefore measured on the old code path, not remembered.

## Results

### The four confirmed findings

| Finding at `98b0a35` | Reproduced there | Now |
| --- | --- | --- |
| A guest who blocks the host vanishes from the host's list, cannot be removed, keeps the seat, can honk at others and join the host's relay; the room reports full at five of six | Yes, each part | Blocking the host leaves the meet. The host's roster and the seat count always agree. |
| Removing a guest leaves the invite valid for a fresh profile | Yes | The code is replaced on removal and on a host block |
| A report lasts an hour in memory, is unreadable and names ids that vanish | Yes | Kept on disk with stable handles and context; read, resolved and acted on with `server/admin.mjs` |
| The client ignores acknowledgements and drifts toward a delayed pose | Yes: figures below | Unacknowledged steps are replayed on the authority's pose; steering equals solo |

Also reproduced and fixed: one visitor holding all 48 sockets in 3.6 seconds with nobody else admitted; a resume answered "expired" while the old socket looked alive; "already connected" for a device whose tab was discarded.

### Driving: before and after

Output of `npm run netcheck`.

**Steering.** Time for yaw rate to reach half its settled value after a full steering step, in milliseconds.

| Speed | Round trip | Solo | Now | 0.9 path |
| --- | ---: | ---: | ---: | ---: |
| 8 m/s | 100 ms | 167 | 167 | 226 |
| 8 m/s | 200 ms | 167 | 167 | 269 |
| 8 m/s | 300 ms | 167 | 167 | 255 |
| 14 m/s | 100 ms | 100 | 100 | 131 |
| 14 m/s | 200 ms | 100 | 100 | 133 |
| 14 m/s | 300 ms | 100 | 100 | 138 |

**Snapshots stalled** at 26.9 m/s on Redspan: how far the truck was pulled back.

| Stall | Now | 0.9 path |
| ---: | ---: | ---: |
| 150 ms | 0 m | 1.25 m |
| 300 ms | 0 m | 6.38 m (cut) |
| 450 ms | 0 m | 10.56 m (cut) |

**Input stalled** at the same speed: effect on the driver now.

| Stall | Put back | Truck stopped by the authority |
| ---: | ---: | --- |
| 150 ms | 0 m | no |
| 300 ms | 0 m | no |
| 450 ms | 0 m | no |
| 1000 ms | 0 m | no |
| 2400 ms | 42.68 m | yes, where it was last confirmed |

The last row is the intended limit: after 1.5 seconds with no input from a moving truck, the authority stops it, and a driver who kept going on their own screen is put back to that spot.

**What another driver sees** of a moving truck, and what its own driver feels, over 30 seconds.

| Link | Uneven samples now | 0.9 path | Driver pulled back now | 0.9 path |
| --- | ---: | ---: | ---: | ---: |
| 100 ms ± 25 | 0 % | 0 % | 0 m | 0.37 m |
| 300 ms ± 60 | 0 % | 0 % | 0 m | 0.79 m |
| Cellular: 180 ms ± 30 with stalls of 120–300 ms | 0.5 % | 0 % | 0 m | 1.22 m |
| Poor cellular: stalls of 200–480 ms | 7.5 % | 0 % | 0 m | 5.18 m (5 cuts) |

This is the trade the new design makes. On 0.9 the authority kept every truck moving on its last known controls, so other drivers always saw smooth motion while the driver themselves was tugged back. Now the authority only moves a truck by what its driver actually did, so the driver is never tugged, and on a poor link other drivers see that truck pause briefly and catch up. An "uneven sample" is a 50 ms snapshot in which the truck advanced less than half or more than 1.6 times what its speed implies.

**Traffic** for one driver, application bytes per second before WebSocket, TLS and TCP framing.

| State | Up now | Up 0.9 | Down now | Down 0.9 |
| --- | ---: | ---: | ---: | ---: |
| Driving, two in the room | 1471 | 2322 | 4567 | 4574 |
| Parked on the road, alone | 0 | 104 | 132 | 133 |

The 0.9 upstream figure here is higher than the 1,442 B/s in [QA.md](QA.md) because the scripted driver steers with long decimals where a keyboard sends whole numbers.

### Scenarios

All on the virtual clock unless marked.

| Scenario | Result |
| --- | --- |
| A whole route at 100 ms ± 15, 200 ms ± 40 and 300 ms ± 60, three different trucks | No cuts. Largest replay disagreement under 3 cm. The authority never stopped a truck. |
| Six drivers at 100, 140, 180, 220, 260 and 300 ms round trips, one at 30 frames a second, one on a rough link, driving a full Mill circuit relay | Finished. During it one driver's path died silently, one dropped cleanly, and the host vanished and a connected driver took over. All six kept their seats and identities, all six saw the same finish time and the same credits, and the three drivers whose links stayed up were never cut or put back. |
| A phone changes network: the path dies and neither end is told | The client gives up on the silent socket after six seconds and resumes; the authority hands the seat over although it still thought the old socket alive. Back in the meet within nine seconds. On 0.9 the answer was "expired" and the driver was dropped to solo. |
| The reply carrying a rotated ticket is lost | The next attempt with the old ticket succeeds. Once the client has spoken, a replay of that ticket is refused. |
| Host away longer than the host grace | A connected driver becomes host with a new code. The former host keeps the seat and returns as a guest. |
| Seat grace runs out | The seat is released, the driver is told "Connection lost", and the seat can be filled. |
| Server restarted, gracefully and by crash | Every driver ends in solo with a clear message and no stored ticket. Nobody is left reconnecting. A new meet can be started at once. |
| A modified client claiming two steps per real step | The authority integrated no more than real time plus the stall allowance. |
| A modified client alternating large batches with "pause" | Found during this pass: the pause handler finished queued steps for free, and such a client was integrated at about twenty times real time. Fixed; the test fails on the earlier handler. It now covers less ground than an honest driver. |
| Resume chosen after a reload, with no network on the first attempt | The saved ticket is kept and retried; the driver is back in their seat when the network returns. |
| A fault injected into one meet, and into one message handler | That meet ends with a plain message and gives back its seats and tickets; that one connection closes. The other meet never notices and the server keeps taking new ones. |
| A wire v3 client and a streaming client in one room | Both drive, each sees the other. |
| A page frozen for 220 ms | No cut and no put-back. |
| Pausing while moving | The authority stops the truck within 5 cm of where the driver saw it stop. |
| Parked on the road | No upstream bytes at all. |
| A report with the data folder removed underneath the running server | The meet carries on, the driver is told the report was not kept, the failure is logged once. |
| A phone away while an activity is cancelled and its clubhouse retired | Back in the meet it shows neither. A driver who only dropped for a moment is sent the wall and the activity again. |
| Three trucks in a file, the ends out of reach of each other, and the last driver blocks the middle one | That driver is told there is no convoy. Before, they were told about a convoy of two shaped by a truck they could not see. The host still has all three. |

### The first independent review

After the work above was pushed (commit `715809a`), a reviewer with no knowledge of how it was built read the server and shared code and wrote its own probe scripts against it. Those scripts are the "before" for this table; they are not in the repository. Every row is now a regression test.

| Found at `715809a` | Reproduced there | Now |
| --- | --- | --- |
| One address with fresh identities sent 40 reports; the next 84 reports from another household were all refused | Yes | Six from one visitor, then `limit`; the other household's report is on file. A refusal spends none of the driver's own allowance |
| A driver dropped from a clubhouse, and one removed for the evening, each walked back in as a new identity with the permanent code | Yes | The invite is replaced on a drop; a removal for the evening pauses enrolment; the door only ever admits the roster |
| A member hosting first, with a block against the founder, kept the founder out of their own clubhouse | Yes | The founder is seated and the member makes room. Between equals the meet stays the host's |
| One address founded 512 clubhouses in under six minutes and filled the table | Yes | Two from one visitor, then `limit`; a clubhouse nobody else joins goes after 30 days |
| A design from a driver the recipient had blocked after the draw arrived at the Secret Santa reveal with that driver's id | Yes | A workshop gift instead; the santa is no longer told who they had. A mute keeps the row and withholds the offer |
| A truck hidden during a Build-Off showed its new paint on the clubhouse wall | Yes | The wall shows what the meet shows |
| A ribbon could be given to, or drawn in the name of, a driver across a block | Yes | Refused; a drawn ribbon is credited to nobody |
| "Pause" still finished a few queued steps outside the allowance (8.2 m gained in 20 s) | Yes | Free only about once a second; ten seconds of trying moved the truck under 12 m and integrated no more than real time allows |
| An operator's refusal of a device left the invite unchanged | By reading | Replaced, and a fresh profile with the old code is refused |
| A dropped driver turned away from another meet lost the seat they still had | By reading | The seat is given up only once the new meet has said yes |
| An IPv6 /48 counted as 65,536 visitors | By reading | Four hundred /64s from one /48 got no more than three visitors' worth of sockets, rooms, reports and clubhouses, and took 18 entries in the visitor table |

### The second independent review

The fixes for that table (commit `b93227a`) were then given to a second reviewer in the same way, with the instruction to break them. It ran about thirty probes of its own, including a fuzz that calls the authority directly (1.6 million operations) and one for the visitor limits (1.2 million). It found no crash, no meet left inconsistent, no id leaked across a block and no accounting error in the limits. It found the following, which its probes reproduced at `b93227a` unless marked.

| Found at `b93227a` | Now |
| --- | --- |
| A guest left hosting a clubhouse meet filled its six seats with fresh identities and kept extending it. The founder was refused by the door and by the invite, and with no seat could not manage the clubhouse | A keeper or the founder takes a seat in a full meet: the newest arrival of the lowest standing is told `bumped`. With nobody from the clubhouse left in it, a meet stops being the clubhouse's and the clubhouse opens afresh |
| With the founder and a keeper both dropped, the one connected driver was made host and then removed in favour of the keeper's held seat, over and over | The connected driver hosts. A held seat is let go before anyone connected is put out |
| Handing a clubhouse meet to a member whom a keeper had blocked removed the member | The member hosts; the keeper, whose block it was, leaves. A meet cannot be handed to someone who would have to step straight out |
| A keeper who had blocked both the host and the founder arrived: the host was put out, then the keeper could not stay either | Refused at the door; nobody is moved |
| After a kick or an operator's refusal, a new identity with the same invite enrolled at the next meet | An operator's refusal replaces the clubhouse invites that device knew. A kick is for the evening by design: see the remaining risks |
| A device removed from a clubhouse for good entered its meet as a guest with tonight's invite | Refused |
| Tonight's host, a plain member, enrolled anyone they let in, by tonight's invite and `club join` | `club join` is only for drivers present at the founding |
| Four meets stayed charged to a visitor with no seat in any of them, who could not host again | A meet counts against the visitor hosting it, up to that visitor's allowance |
| Six refused attempts a second from one /56 kept the connection rate of its whole /48 empty: a neighbour got 1 of 20 attempts | A refused attempt spends only the visitor's own rate. Someone holding the /48's sockets still shuts out that /48: see the remaining risks |
| A driver alone in a dropped meet, starting a new one from an address at its limit, lost the old seat and was refused the new one | Refused, and the seat is kept. Where the old meet counts against the same address, the new one takes its place |
| `club drop`, `keeper` and `hand` answered `host` for a device on the roster and `invalid` for one that was not, to anyone | Rights are checked first: without them the answer is always `host` |
| One garage edit sent 12.6 KB of crew wall to each of 24 members, five times a second if wanted | The wall carries a truck only for members who are away, and is not sent for a garage edit |
| A clubhouse written by `715809a` was not read by `b93227a` | Read once, moved to the new files, and the old file removed |
| A clubhouse nobody joined was never let go on a server restarted nightly | The first sweep after start-up trims |
| `admin clubs` failed on one damaged file | It lists what the server would load |
| Handing a clubhouse on made a fifth keeper | The old founder becomes a member when there is no keeper's place |
| A design offer for a truck under wraps was accepted only for its real model | Judged against the truck the sender is shown; quietly not delivered otherwise |
| Four pauses in a row each finished a cushion of steps for free (no speed gained) | Two |
| Handing a meet on left drivers showing an activity entrant who had gone | Announced again |
| By reading: a roster change reached disk up to five seconds late; a convoy coming back into view kept its old start time | Written at once; the tracker is emptied when there is nothing to track |

Each row has a regression test except the pause count, which the existing pacing tests bound.

**The re-check.** The reviewer re-ran every probe and both of its fuzzers on the fixed code (`1d32846`) and wrote a third fuzzer for seats taken in a full meet: 7,969 arrivals at a full meet with random roles, blocks, held seats and codes, with no exception and no inconsistency. Fourteen findings were gone. It found three more. The first was a regression of mine: with meets counted against whoever hosts them and no limit on that, two addresses took all 64 meets by leaving them to each other (`rooms 64 of process cap 64, counted against B: 64`). Now a meet never counts against a visitor who already hosts four, and one that nobody left has room for ends with its host: twelve tries leave four meets, and a third visitor can still host. The other two were in the seat a keeper takes: it could be in a meet that had just stopped being the clubhouse's, and a connected guest could be asked to go while a seat was only being held. Both have tests.

**A last confirmation.** Run once more on those fixes (`c23fadb`), every probe and fuzzer was clean and no address could be counted for more than its allowance over any route (leaving, handing over, a dropped host, resuming from the other address). It found three side effects of the new rule that a meet ends when nobody left has room for it. An arrival could set it off: a keeper given precedence over a host, or taking the host's seat in a full meet, when every address present already hosted its fill, ended the meet for everyone, and once did so while being refused. Now such an arrival is refused before anything is given up, there or elsewhere. Removing tonight's host from the crew in the same situation left the ended meet's invite on the books. And inside a full /48 a meet ended although someone there could have taken it without the /48 hosting any more than before. All three have tests.

### Message fuzz

`test/fuzz.test.mjs` runs fourteen real clients on the virtual clock against the real authority, with a store that keeps clubhouses. Each run sends about five thousand messages chosen by a seeded generator: every message type the game has, with real ids and handles taken from what that client was shown, one in twelve damaged (a missing or extra field, a wrong type, another message's field, a broken build, malformed JSON). A third of the messages follow whatever garage activity is running, so runs reach the lineup and the reveal. Meanwhile connections are cut, drivers who end up outside a meet host a new one or try a code they could know, including clubhouse invites and doors and codes that have gone stale, sometimes arriving with blocks already set, and half way through the server is replaced. Seats are held for twenty seconds here instead of three minutes, so seats running out and hosts being replaced happen many times a run. One run in three is crowded: nearly everyone heads for the same clubhouse, so its meet fills and those who look after it arrive to find no seat.

After every four hundred messages and at the end, the books have to balance: no server fault; one invite per meet; each meet counted against exactly one visitor and no visitor beyond their allowance; a host who is in the meet, can see every seat and has not blocked anyone there who is above them; one seat per device; every seat with its ticket and no ticket without a seat; no removed device seated; finite poses; bounded input queues; each clubhouse with exactly its invite and its door, one founder, no more than four keepers, nobody dropped still on the roster; each clubhouse meet with someone from its clubhouse in it; activities only among drivers who are present. When the network has gone quiet, each driver's own roster must be exactly the seats they may see, and they must be showing the crew wall and the activity that exist and none that do not. When everyone has left, the server must hold nothing and every room allowance must have been handed back.

CI runs three seeds, about fifteen thousand messages: one crowded, one where each address may host a single meet, one plain. Beyond that, 300 seeds (1,765,662 messages) ran here on the final code without a fault or an imbalance. Earlier in the pass, batches adding up to more than ten million messages had run clean on the code as it then was. Every phase of both activities, relays, convoys, removals, seats running out, seats taken in a full meet, clubhouse founding, retiring, roster removals and restarts were reached.

The fuzz found one thing the first review had not: a driver who was away while an activity ended or a clubhouse was retired came back still showing it, because the message saying so had gone to a dead connection, or to nobody. The room object now starts empty at every entry and the authority says again whatever exists. Later its checks caught a slip in the second round of fixes before it was committed. The second reviewer's own fuzz found what this one had missed, a fifth keeper, because this one rarely names four.

### Fixtures

`test/fixtures/physics.json` holds 23 recorded drives, 19,005 steps: three route runs in different trucks and weather, reversing, a handbrake turn, gravel and dirt in rain, a pier rail, the bridge edge, and the same slalom for each of the 15 trucks. Each carries the pose the simulation must reach every one or two seconds. A change to `shared/drive.mjs`, `shared/roads.mjs` or truck tuning that moves any truck by more than 2 mm fails the test until the fixtures are regenerated on purpose with `node test/tapes.mjs --write`. Prediction is exact only because the browser and the authority run identical driving code, so this is the guard on that.

The same tapes check the property prediction rests on: taking the pose the authority would send, in millimetres, and replaying 24 steps (a 300 ms round trip plus the cushion) lands within 0.87 mm of the uninterrupted drive across 415 windows, and within 1 mm even through a collision.

`test/fixtures/network.json` holds ten scripted network runs with the outcome each must produce: who is host, how many trucks were stopped for stalling, and for each driver whether they are connected, their seat, how many corrections they received and the largest disagreement found.

### Rendered check in a real browser

`test/net-browser.mjs` drives two rendered players on the production bundle with real key presses and watches the frames on the wire. In this container, eight complete passes: four before the independent reviews, then one after each review and each of the two re-checks, the last on the final code:

- Both players join, reach the road and drive on the input stream.
- Every batch sent is well formed, step numbers increase, and after both trucks park the last step each player reported is exactly the last step the authority accounted for (for example 231 of 231 and 224 of 224). No step was dropped and the server recorded no fault.
- In six of the eight passes no truck was stopped for stalling. In two, single frames took longer than a second and a half at this frame rate and the authority stopped a truck twice, which is the rule working. The check asserts no such stop only when the frame rate is playable.
- The speedometer agrees with the authority.
- A pause is one clean stop.
- A forced socket loss resumes by itself with a new ticket, and the player drives again.
- Nine seconds offline with the socket left dangling: the seat is kept and the player is back in the same meet.
- No page errors other than the browser's own "disconnected" lines during the offline spell, and no request to any other origin. Whether the browser logs such a line depends on how soon it notices the dead socket; the last four passes had none, and the check no longer insists on one.

At these frame rates each frame carries six or seven steps, which exercises batching and the cushion at its limit; it says nothing about feel.

**On GitHub's hosted runner** the core job passes in about 25 seconds. The rendered check was tried there twice and is not part of CI: with two software-rendered players the runner draws about one frame every two seconds, and at that rate the authority correctly treats a moving truck as stalled and stops it, so the trucks never get going. It needs a machine that manages at least a few frames a second.

### The 0.9 client, unmodified

`test/old-client.mjs` serves an earlier release's web bundle from this authority and drives two rendered players with it. Built from `main` at `98b0a35` (the build reproduced the 0.9 web shell fingerprint `a61c9dd728336e90` and the 2,330,813-byte offline file), the 0.9 client hosted, joined by link, drove on one control per packet, resumed by itself after a forced drop, and removed a guest, with no page error and nothing refused by the authority. It was repeated after each independent review and each re-check, the last time on the final code, with the same result. The header of that file has the three commands to repeat it against any release.

## What this does not show

### Still needs real phones and separate networks

None of this can be simulated honestly. Each item needs at least two physical devices on different connections reaching one server over HTTPS.

1. **Feel.** Whether steering, braking and the eased corrections feel right on a touch screen at real frame rates. The figures above say the numbers match solo; a thumb has not confirmed it.
2. **Real latency and jitter.** Home Wi-Fi to a cellular phone, and two phones on different carriers. The simulated links are in order and well behaved compared with a train or a crowded cell.
3. **Wi-Fi to cellular handoff while driving.** The half-open case is simulated and passes; the real thing varies by phone and browser, in particular how long Safari takes to notice.
4. **App switching and screen lock.** iOS and Android suspend pages differently. Check a call or a screen lock of 10 seconds, 1 minute and 4 minutes, and that the driver is back in the meet for the first two and told plainly for the third.
5. **Safari and the Home Screen app.** Session storage and IndexedDB behave differently there, and the reconnect ticket and device key live in them. Check that a reload offers Resume and that a discarded tab can reclaim its seat with the code.
6. **A real reverse proxy.** That the proxy forwards the WebSocket upgrade, sets the visitor header, and that two households are counted as two visitors. `test/secure-loopback.mjs` simulates TLS on one machine only.
7. **Six real people.** Six phones in one meet for twenty minutes: heat, battery, frame rate, and whether six trucks on a rough link look acceptable to each other.
8. **Host loss in practice.** The host walks out of range mid-relay. Everyone else should see a new host within about a minute and the relay continue.
9. **A real controller** for the input path, and the report, block and removal flows with their new wording.

### Re-run on the PC

The client bundle changed, so the 0.9 fingerprints in [QA.md](QA.md) no longer describe a build of this branch. Before calling it a candidate:

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
npm.cmd test
node scripts/verify.mjs core player layouts social cards models
node scripts/verify.mjs fullgrid
node scripts/verify.mjs performance cedar beacon mill
node test/net-browser.mjs
```

Expect these to need attention:

- `test/meet.mjs`, `test/full-grid.mjs`, `test/tour.mjs` and `test/secure.mjs` read authority internals. The properties they read (`club.rooms`, `room.members`, `room.banned`, `member.v`, `member.ticket`, `club.reports`, `club.accounts`, `club.tickets`) are all still there with the same meaning. They were not run here.
- The Windows package must be rebuilt: `server/` and `shared/` gained files, which `scripts/windows.ps1` already copies as whole folders.
- The traffic sample in `test/secure.mjs` asserts 500 to 6,500 upstream bytes a second while driving. The new stream measured about 1,470 with a scripted analogue driver and should be lower with keys held; if it falls under 500 the lower bound in that test is what needs changing.

### Not attempted

- Any deployment, public address, tunnel, certificate, hosting purchase or change of repository visibility.
- Accessibility, layout, art, sound and performance: unchanged by this pass and covered by the 0.9 record.
- Load beyond six drivers in a handful of rooms. The per-visitor limits are tested for correctness, not for capacity.
