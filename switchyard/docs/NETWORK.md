# Private meets and the hosting boundary

Switchyard 0.9 uses one process as the room authority. The shipped Windows program and `npm start` listen only on `127.0.0.1:47321`. All tests used synthetic guests on this computer. There is no public discovery, external service, relay subscription, user account, social graph, remote matchmaking or live moderation. The offline HTML cannot join a room.

## What a code does

The host starts a room with up to five other drivers. The authority creates a 12-character invite from a 32-symbol alphabet with a 30-minute lifetime. The host may rotate it or lock new joins. Only the host receives the current code in the roster. A driver with a valid code can pass it on. Use it only with people you intend to admit, then lock the room. A room lasts at most four hours and disappears on server exit.

A copied link carries the code in its URL fragment. The client reads it, removes the fragment, and opens the Crew sheet. A valid invitation never triggers an automatic join. The player checks the invitation and chooses Join. A loopback URL sent to another PC leads back to the other PC, so it does not provide remote access.

## Authentication, reconnection and privacy

1. The page requests a WebSocket only for Host, Join or Resume, or to reconnect a previously authorized session. The server accepts `/club` with the configured Host and exact Origin and returns a fresh connection challenge. Secure browser contexts are required. [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API)
2. The guest creates a nonextractable ECDSA P-256 private key with Web Crypto and stores the key pair in IndexedDB when available. The guest signs a domain-separated challenge binding the wire version, origin and one-time nonce. The authority verifies the proof before admitting a guest. It derives an internal identity from the public key. The private key is never sent to the room. One live or reconnectable participant is allowed per identity.
3. This verifies possession of a device key. It does not verify the age, name or identity of a person, provide a portable account or stop fresh identities after storage is cleared. Separate browser profiles make independent drivers. Failed persistent key storage can prevent a reload from resuming. A public product needs account and abuse controls appropriate to its audience.
4. A random, single-use resume ticket is issued to one guest, held in session storage if allowed and indexed by digest on the server. Resume also requires the original key. On disconnect, the server stops the truck, marks the driver offline and retains a slot for 30 seconds. Reconnection rotates the ticket and restores the room, slot and vehicle. A reload with a saved ticket shows the Resume action. An explicit leave frees the slot. If the host leaves or times out, the server selects a remaining guest, preferring a connected driver, and rotates the code.
5. The server sends a separate roster and pose list to each viewer. Room-local IDs and pairwise handles support mute and block. Building, profile and visibility changes refresh the roster. Muting suppresses the driver's signals and design offers. Blocking filters both directions, including poses and contributions. A host block removes that guest from the room. A block cannot prevent somebody from using a different identity. An active shared relay can still affect the room's gate progress.
6. Only the current truck setup, public callsign, slot, status, lights, allowed controls and event state travel through the game protocol. The server also processes room credentials, privacy handles and report records. The game does not upload saved presets, imported files, photos, a contact list, real-world location or microphones. There is no open text field for chat, voice or arbitrary image upload. A user's selected preset name stays local.
7. Signals are limited to 12 choices, including horn. The client retains at most four recent signals for a 30-second display. A proposal is a validated build for the recipient's current truck in the garage. Each recipient can keep one per sender for 90 seconds. The preview is local and needs **Use build** for adoption. The room server can read the data. Access is scoped, without end-to-end encryption.
8. Reports have four fixed reasons and return an acknowledgement. The last 128 receipts, timestamps, sender, subject, reason and room IDs are held only in process memory. Cleanup runs every ten seconds and removes entries at an hour. Stopping the server clears them. A receipt does not mean that a human saw it. A staffed review queue, retention policy, escalation and appeals would need to be agreed before a live service.

## Simulation and protocol

The application exchanges bounded JSON over WebSocket protocol version 3. Both sides share `shared/catalog.mjs`, `shared/roads.mjs`, `shared/drive.mjs` and `shared/wire.mjs`. The service rejects binary frames, unknown fields, out-of-range values and invalid room targets. It checks host permission on time, weather, shared pins, locking, rotating, removing, transferring, relay start/end and closing.

- The driver sends monotonically sequenced steering, gas, brake and handbrake input. Clients cannot assign a world position, finish time or gate. A separate stop message releases controls for menus. The authority runs at a fixed 60 Hz, stops applying stale controls after 450 ms and halts the truck after 1.5 seconds without fresh input. The simulation checks terrain, water, structures and props. Trucks can pass through one another to avoid blocking the road.
- The authority computes accepted setup tuning and only accepts ordinary part edits from the garage. It validates jump destinations and slot placement, withdrawal and late relay entry. Each guest decides whether to join a relay. A participant can return to free driving. Nonparticipants keep their position and can ignore the offer.
- Moving road views receive up to 20 regular snapshots per second plus event updates. Idle or garage views use roughly one per second. Each compact pose has 17 fields including ID, position, heading, velocity, travel, steering, yaw rate, slip, acceleration, lateral acceleration, gear, impact, surface, reverse delay, reset counter and last accepted input. Positions use millimetres. Angles use ten-thousandths of a radian.
- The local player predicts motion and corrects toward the authority. Remote trucks use a 113 ms interpolation delay, a ten-snapshot buffer and at most 140 ms of extrapolation. Reset counters invalidate old samples. Large jumps are snapped to the authoritative state. A hard pause or reconnect stops motion.

### Limits in this build

| Scope | Limit |
| --- | --- |
| Whole process | 128 HTTP connections, 48 WebSockets, up to 64 rooms including reconnect grace |
| HTTP and upgrade rates | 160 file requests/s with burst 320, 5 upgrade attempts/s with burst 30 across this process |
| Per connection | 6,144 bytes per message, 50 messages/s with burst 80, no compression, 12 seconds to join |
| Per driver | 32 drive messages/s, 5 setup commits/s, 3 management actions/s, 0.6 travel actions/s with bounded bursts |
| Social | 0.65 signals/s with burst 3, 0.08 offers/s with burst 2, 0.05 reports/s with burst 2 |
| Backpressure | Client skips sends over 32 KiB queued, authority skips snapshots over 64 KiB and closes overloaded sockets over 128 KiB on sends |
| Long-lived state | No database. 6 drivers per room. 64 mutes and 64 blocks per guest. No data migration or recovery across server restart. |

These are small-session guardrails. A public edge would need independent per-client quotas, abuse response, capacity measurement, monitoring and a review of which metadata can be retained. The server has no privileged HTTP control endpoint and no cross-room chat. It serves only the build allowlist, plus the worker. The browser app never requires a third-party CDN. [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)

## Taking a private test beyond this PC

This handoff makes **no deployment, public tunnel, firewall change, certificate installation or paid service**. An owner-approved remote test would require all of the following.

1. Provide a reachable host with trusted HTTPS, network access restricted to the intended pilot, an accountable operator and enough capacity for the test group. Keep the backend on loopback. Use a dedicated hostname and origin with no path prefix.
2. Put a trusted TLS reverse proxy on the same machine. Forward HTTP and WebSocket upgrades at `/club`, preserve the public Host and browser Origin exactly, and avoid logging invite material, tickets or message payloads. The supported external configuration is `SWITCHYARD_ORIGIN` set to the exact lowercase canonical HTTPS origin without a trailing slash when starting `node server/start.mjs`. Invalid or mismatched origins fail closed. The Windows EXE intentionally ignores this variable.
3. The authority is the sole route for traffic between players. No peer-to-peer transport, NAT traversal or separate WebRTC relay is required for this implementation. A static host or the HTML preview alone cannot create online rooms. All browsers must use the same trusted origin and reach the same room process. A restart ends its meets.
4. Before admitting outside players, agree on durable identity, room abuse controls, contact and data policies, moderation ownership and operator access. Pilot on real iOS and Android devices across separate networks. Check Wi-Fi and cellular handoff, suspension, expired invitations, privacy filters, host loss, power, bandwidth and frame pacing.
5. This candidate has a local simulation of the secure proxy path in `test/secure-loopback.mjs`. It uses an in-memory, one-day certificate for an isolated test browser. It does not install trust system-wide. The test credential and browser trust switch are for this fixture only. No external network or origin was exercised.
