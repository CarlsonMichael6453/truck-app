# Private meets and the hosting boundary

Switchyard uses one process as the room authority. The shipped Windows program and `npm start` listen only on `127.0.0.1:47321`. Every test so far used synthetic guests on one computer or a simulated network. There is no public discovery, external service, relay subscription, user account, social graph, remote matchmaking or live moderation. The offline HTML cannot join a room.

This page describes the server and networking pass that followed candidate 0.9. Three companion documents sit beside it in the source: `docs/SECURITY.md` for access boundaries and remaining risks, `docs/QA-SERVER.md` for what was verified in this pass, and `docs/CLUB.md` for club features.

## What a code does

The host starts a room with up to five other drivers. The authority creates a 12-character invite from a 32-symbol alphabet with a 30-minute lifetime. The host may renew it or lock new joins. Only the host receives the current code in the roster. A driver with a valid code can pass it on. Use it only with people you intend to admit.

Removing a driver, or blocking one as host, bans that device from the room **and replaces the invite code**, so the person removed cannot return from a fresh browser profile with the code they already had. Share the new code with anyone still to arrive.

A room lasts four hours. Everyone is warned ten minutes and one minute before it closes, and the host can extend it. A room disappears when the server exits.

A copied link carries the code in its URL fragment. The client reads it, removes the fragment, and opens the Crew sheet. A valid invitation never triggers an automatic join. A loopback URL sent to another PC leads back to the other PC.

A **clubhouse** has two more codes that do not expire. They name a crew, not an evening. The invite lets a newcomer join the crew while its founder keeps enrolment open, and is replaced whenever someone is removed from the crew. The door only ever admits a device already on the crew's roster, so it is safe to keep and is how members come back. See `docs/CLUB.md`. Clubhouses exist only on a server started with a data folder.

## Authentication, reconnection and privacy

1. The page requests a WebSocket only for Host, Join or Resume, or to reconnect a previously authorized session. The server accepts `/club` with the configured Host and exact Origin and returns a fresh connection challenge. Secure browser contexts are required.
2. The guest creates a nonextractable ECDSA P-256 private key with Web Crypto and stores the key pair in IndexedDB when available. The guest signs a domain-separated challenge binding the wire version, origin and one-time nonce. The authority verifies the proof before admitting a guest and derives an internal identity from the public key. The private key is never sent. One seat is allowed per identity.
3. This verifies possession of a device key. It does not verify the age, name or identity of a person, provide a portable account or stop fresh identities after storage is cleared.
4. Only the current truck setup, public callsign, seat, status, lights, controls and event state travel through the game protocol. There is no open text field, voice or image upload. A user's preset names stay local.
5. Signals are limited to 12 choices, including horn. A design proposal is a validated build for the recipient's current truck. The preview is local and needs **Use build** for adoption. The room server can read the data; there is no end-to-end encryption.

### Reconnecting

A random resume ticket is issued to one guest, held in session storage and indexed by digest on the server. Resume also requires the original key.

- On disconnect the server stops the truck, marks the driver offline and keeps the seat for **three minutes**. An explicit leave frees it at once.
- A resume **takes over** the seat even when the server has not yet noticed the old connection die, which is the usual case when a phone changes network. The abandoned connection is told `replaced`.
- Each resume rotates the ticket. The ticket just presented stays valid until the client says something on the new connection, so a reply lost in transit cannot strand the seat. After that a replayed ticket is refused.
- The same device joining the same meet again with its code reclaims its seat. Joining a different meet while still connected elsewhere is refused. A dropped seat elsewhere is given up only once the new meet has accepted the driver, so being turned away costs nothing.
- After every entry, new or resumed, the client starts with no crew wall, garage activity or convoy and the authority sends whichever exist. Something that ended while a phone was away can therefore never be left on its screen.
- The client treats six seconds of silence as a lost connection, because the authority sends every driver at least one snapshot a second. It retries quickly at first, keeps trying for the whole three minutes, and tries at once when the device comes back online or the page becomes visible.
- The server pings every five seconds and gives up on a socket that has not answered by the next ping, so a path that died silently is noticed within ten seconds.

### Hosting and blocking

- If the host is away for more than **45 seconds** and another driver is connected, that driver becomes host and the code is replaced. The former host keeps a seat for the rest of the three minutes and returns as a guest. The successor is a connected driver: in a clubhouse the one with the highest standing, otherwise the one with the fewest blocks against others, then the lowest seat.
- The server sends a separate roster and pose list to each viewer. Room-local ids and pairwise handles support mute and block. Muting suppresses a driver's signals and design offers. Blocking filters both directions, including poses, chords, convoy membership and activity results.
- **The host can always see and manage every seat.** A guest who blocks the host leaves that host's meet; a host who blocks a guest removes them. When the host changes, the same rule is applied to the new host. In a clubhouse a host's block cannot move someone of higher standing in the crew: the host steps out instead, so a member hosting for the evening cannot keep its founder out. A keeper or the founder can also take a seat when the meet is full; the newest arrival of the lowest standing makes room.
- An operator's refusal of a device removes it from its meet and replaces that meet's invite as well.
- A block cannot prevent somebody from using a different identity. An active shared relay can still affect the room's gate progress.

### Reports

Reports have four fixed reasons and return a receipt. With a data folder they are written to disk with a keyed handle for each device, both callsigns and trucks, and the preset signals the reported driver sent in the last ten minutes. They are kept 90 days and the operator reads them with `node server/admin.mjs reports`. Without a data folder they are held in memory for an hour. The receipt says which, in its `kept` field.

A driver who has just left can still be reported for 15 minutes by anyone who could see them. Asking twice for the same driver and reason returns the same receipt. Nobody reviews reports live; that needs a person and a policy.

A new device identity costs nothing, so reports are also counted per visitor: six, then one every ten minutes. One visitor cannot use up the server's allowance for everyone, and alone cannot file enough to push an older report out of the files before its 90 days are up. A report refused for that reason answers `limit` and spends none of the driver's own allowance.

## Simulation and protocol

The application exchanges bounded JSON over WebSocket protocol version 3. Both sides share `shared/catalog.mjs`, `shared/roads.mjs`, `shared/drive.mjs`, `shared/wire.mjs` and `shared/predict.mjs`. The service rejects binary frames, unknown fields, out-of-range values and invalid room targets.

Everything added in this pass is optional. `entered` now carries `caps`, `grace` and `policy`; a 0.9 client ignores them, keeps sending one control per packet and is served exactly as before. The new messages (`convoy`, `chord`, `activity`, `club`, `notice`) are ones a 0.9 client already ignores or already shows.

### Driving

- **Input stream.** A client that sees the `steps` capability reports every fixed 60 Hz step it simulates, once, in order. A `drive` message carries the number of its last step, the reset counter the client has adopted, and run-length `steps` of gas, brake, steer, handbrake and a count. Pedals and steering are in thousandths so both sides integrate identical numbers. Steps are sent three at a time, about 20 messages a second. Steps for an older reset counter are void. The exact shape is in `shared/wire.mjs`.
- **Authority.** It integrates each reported step exactly once, at one step per server step, a few steps after arrival so ordinary jitter never leaves a truck without input. That cushion adapts between 3 and 12 steps. Clients cannot set a position, a finish time or a gate, and nobody is integrated faster than real time plus a stall allowance.
- **Stalls.** A stall of up to **1.5 seconds** is caught up in full, at up to three steps per server step. A moving truck that reports nothing for longer is stopped where it was last confirmed and its reset counter moves on. A parked truck with centred controls reports nothing at all.
- **Prediction.** Each pose carries the number of the last step the authority accounted for. The client replays the steps after it on that pose and compares the result with its own truck. Agreement inside 3 cm and 0.003 rad is left untouched, so online steering is the solo steering. A real difference is eased in over about a quarter of a second. Beyond 6 m, or after a reset, the truck is placed.
- **Other drivers.** Remote trucks use a 113 ms interpolation delay, a ten-snapshot buffer and at most 140 ms of extrapolation. Moving road views receive up to 20 snapshots a second; idle and garage views about one.
- Trucks can pass through one another. A separate stop message releases controls for menus; the authority first finishes the steps the driver already took, so the truck stops where they saw it stop. The few steps still waiting in the cushion are finished for free about once a second; anything more comes out of the real-time allowance.

### Limits in this build

| Scope | Limit |
| --- | --- |
| Whole process | 256 HTTP connections, 96 WebSockets, 64 rooms including reconnect grace, 320 file requests/s (burst 640), 24 new sockets/s (burst 72), 120 reports then one every 20 s, 12 new clubhouses then one an hour |
| Per visitor, when the proxy names them | 10 WebSockets, 1.5 new sockets/s (burst 14), 80 file requests/s (burst 220), 4 rooms hosted, 6 reports then one every 10 minutes, 2 new clubhouses then one every two days |
| Per IPv6 /48 | Three visitors' worth of each of the above in total; its first 16 /64s are counted separately and the rest share one visitor's allowance |
| Per connection | 6,144 bytes per message, 50 messages/s with burst 80, no compression, 12 seconds to join, one enter attempt every 2 s after a burst of 5 |
| Per driver | 40 drive messages/s, 5 setup commits/s, 3 management actions/s, 0.6 travel actions/s with bounded bursts |
| Social | 0.65 signals/s with burst 3, 0.08 offers/s with burst 2, 0.05 reports/s with burst 2 |
| Input stream | 96 steps per message, 2 s queued, 1.5 s stall allowance |
| Backpressure | Client skips sends over 32 KiB queued, authority skips snapshots over 64 KiB and closes sockets over 128 KiB |
| Stored, with a data folder | Reports 90 days in up to four 4 MiB files; 512 clubhouses of up to 24 members, one small file each, removed after 180 unused days, or 30 if nobody but the founder ever joined |

A visitor is one IPv4 address or one IPv6 /64. An IPv6 /48 is what a single customer of a hosting company or tunnel broker can hold, so everything inside one is also held to a few households' worth together. A meet counts against the visitor who is hosting it, not the one who opened it, and never against a visitor who already hosts four: if a host leaves and nobody remaining has room for the meet, it ends. On a single PC there is no proxy and every browser profile is the same local peer; that peer is given the whole process allowance, as before.

The server has no privileged HTTP endpoint and no cross-room chat. It serves only the build allowlist, plus the worker. The browser app never requires a third-party CDN.

## The operator's data folder

Set `SWITCHYARD_DATA` to a folder only the server's account can read. Without it nothing is written, reports last an hour in memory and clubhouses are off. The Windows player ignores it.

```bash
SWITCHYARD_DATA=/var/lib/switchyard node server/start.mjs
node server/admin.mjs reports --data /var/lib/switchyard
node server/admin.mjs resolve <receipt> spoke to the host
node server/admin.mjs deny <device handle> --days 30 --reason "repeated disruption"
node server/admin.mjs club-new --data /var/lib/switchyard
node server/admin.mjs status
```

The command line has no network path. While the server is running it leaves a request file in the folder, which the server applies within five seconds; otherwise it edits the files. A refused device is removed from any meet it is in and cannot host or join until allowed. If the folder becomes unwritable the meets carry on, the failure is printed once, `status` shows it, and drivers are told their report was not kept.

## Taking a private test beyond this PC

This handoff makes **no deployment, public tunnel, firewall change, certificate installation or paid service**. An owner-approved remote test would require all of the following.

1. A reachable host with trusted HTTPS, network access restricted to the intended pilot, an accountable operator and enough capacity. Keep the backend on loopback. Use a dedicated hostname and origin with no path prefix.
2. A trusted TLS reverse proxy on the same machine. Forward HTTP and WebSocket upgrades at `/club`, preserve the public Host and browser Origin exactly, and avoid logging invite material, tickets or message payloads. Start with `SWITCHYARD_ORIGIN` set to the exact lowercase HTTPS origin without a trailing slash. Invalid or mismatched origins fail closed. The Windows EXE ignores these variables.
3. **Tell the server who each visitor is.** Have the proxy set one header to the client's address, remove any copy the client sent, and start the server with `SWITCHYARD_VISITOR_HEADER` naming it, for example `x-real-ip`. The header is trusted only from the local proxy and only its last entry counts. Once it is configured, a request that arrives without a readable address in it shares one strict allowance with every other such request, so a proxy that forgets the header fails tight. Without the setting every visitor shares one allowance and the server says so at start-up.
4. Set `SWITCHYARD_DATA` so reports are kept and can be read, and decide who reads them.
5. The authority is the sole route for traffic between players. All browsers must use the same trusted origin and reach the same room process. A restart ends its meets.
6. Before admitting outside players, agree on identity, abuse controls, contact and data policies, and moderation ownership. Pilot on real iOS and Android devices across separate networks.
7. `test/secure-loopback.mjs` simulates the secure proxy path with an in-memory, one-day certificate for an isolated test browser. No external network or origin was exercised.
