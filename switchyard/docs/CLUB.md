# Club features: what the server and shared logic now do

Clubhouses, convoy formation, the convoy chord, Build-Off and Secret Santa exist as rules and messages. **None of them has a screen yet.** Everything here is additive to wire v3: a 0.9 client in the same room keeps working and simply does not see them, and one of them (entering a clubhouse) already works from the 0.9 Crew sheet.

The rules live in `shared/convoy.mjs`, `shared/activities.mjs` and `shared/clubhouse.mjs`: no DOM, no sockets, no clock of their own, covered by `test/convoy.test.mjs`, `test/activities.test.mjs` and `test/clubhouse.test.mjs`. The authority in `server/club.mjs` paces them and decides who may see what. Nothing here is scored, ranked, timed against anyone or kept as a total. Open design questions are in [the plan for Kiko](PLAN.md).

## Messages at a glance

Sent by the player. Unknown fields and wrong types are refused like every other message.

| Message | Who | Effect |
| --- | --- | --- |
| `{type:'activity', op:'start', kind:'buildoff'\|'santa', theme:0–11, mode:'round'\|'free'}` | host | Opens the gathering phase |
| `{type:'activity', op:'join'\|'leave'\|'ready'}` | anyone | Opt in while gathering, step out any time, or say you are done with this phase |
| `{type:'activity', op:'go'\|'cancel'}` | host | Move to the next phase now, or call it off |
| `{type:'activity', op:'ribbon', id:''\|driver, ribbon:0–11}` | entrant | Hand out your one ribbon during the lineup |
| `{type:'design', id:driver, build}` | santa | Unchanged message. During Secret Santa a design for your assigned driver is held for the reveal |
| `{type:'club', op:'found'}` | host | Make this meet a clubhouse; you become founder |
| `{type:'club', op:'join'}` | a driver who was in the meet when the clubhouse was founded | Put your own device on the permanent roster |
| `{type:'club', op:'leave'}` | a member | Take your own device off it |
| `{type:'club', op:'open', on}` · `op:'renew'` · `op:'rename'` · `op:'drop', tag` | keeper, founder | Enrolment on or off, new invite code, re-roll the crew name, remove a member |
| `{type:'club', op:'keeper', tag, on}` · `op:'hand', tag` · `op:'retire'` | founder | Name a keeper, pass the house on, retire it |
| `{type:'extend'}` | host | Keep the meet open another four hours |

Sent by the authority. A 0.9 client ignores the first four and already shows `notice` as a toast.

| Message | Shape |
| --- | --- |
| `convoy` | `{ids:[front to back], shape:'file'\|'stagger'\|'abreast'\|'', tight, layers:[ids], since}` |
| `chord` | `{ids, root, full}` |
| `activity` | `{kind, phase, theme, mode, born, until, entrants, ready, you:{in, ready, target, done}, results}`, or `{kind, phase:'done'\|'cancelled'}` when it ends |
| `club` | The crew wall, in a clubhouse meet: `{id, name, open, sealed, role, size, limit, code, door, members:[{tag, id, alias, role, build, since, seen}]}`. `alias` and `build` are `null` for a member who is here: take them from the meet's roster by `id`. `{id:''}` when the meet stops being a clubhouse meet |
| `room` | gains `chord` (the crew's root note) |
| `notice` | `{code:'closing', minutes, message}` ten minutes and one minute before a meet closes |
| `entered` | gains `caps`, `grace` (ms a seat is held) and `policy:{reportDays}` |
| `receipt` | gains `kept` |
| `error` | new reasons `activity`, `suspended` and `limit` |
| `ended` | new reason `bumped`: a keeper or the founder needed a seat in a full clubhouse meet |

Every list of drivers in these messages is filtered per viewer: a driver you have blocked, or who blocked you, is never in it.

**Read these from the room object, not from the messages.** `client/room.mjs` keeps the latest of each as `room.club`, `room.activity` and `room.convoy`, each `null` when there is none. Every `entered`, new or resumed, starts all three empty and the authority then sends whichever exist. That matters because a phone can be away while an activity ends or a clubhouse is retired, and nothing tells it afterwards; a screen that kept its own copy from the messages would go on showing them. The messages still arrive and are the moment to redraw.

## Clubhouses

A clubhouse is a crew's permanent home: a roster of device guests, the truck each member last brought, and two codes.

- **Needs a data folder.** On a server started without `SWITCHYARD_DATA`, `club found` answers `unavailable`. A permanent link that vanished on restart would be a false promise.
- **Two codes.** The **invite** (`club.code`) lets a newcomer enrol while enrolment is open. Only the founder and keepers are shown it, and it can be renewed. The **door** (`club.door`) never changes and only ever admits a device already on the roster, so it is useless to anyone else. Every member is shown the door. A screen should save `club.door` and use it for "Back to the clubhouse".
- **Founding.** The host of an ordinary meet sends `club found`. The meet becomes tonight's clubhouse session. Or the operator runs `node server/admin.mjs club-new` and hands the invite to a crew; whoever opens it first becomes founder. One visitor can found two, then one more every two days, and one device three in all.
- **Entering.** Either code goes in the same place as an invite: **Crew → Join with code**, or a `#join=` link. That is why it works on the 0.9 client today. If nobody is there the first one in hosts tonight; otherwise they join the session in progress. Six seats a night, up to 24 members.
- **Membership is opt-in, and the invite is the way in.** Nobody is put on a permanent roster by someone else. The drivers in the room at the moment it is founded may each send `club join`. Anyone later is enrolled by arriving with the invite, while enrolment is open. A guest let in with tonight's ordinary invite stays a guest and cannot join from inside, so tonight's host cannot add to the crew.
- **Members are never locked out by a lock.** Locking tonight's meet stops guests and new enrolments, not members. A member is refused when all six seats are taken, when tonight's host removed them from this session, when they and the host cannot share a meet (see below), or when the operator has refused the device.
- **Those who look after the house always have a seat.** If the meet is full when a keeper or the founder arrives, a seat of the lowest standing below theirs makes room: one that is only being held for someone away if there is one, otherwise the newest arrival, who is told why (`ended`, reason `bumped`). Nobody else is ever moved for a full meet. Without this, filling the six seats would be a way to keep a founder from ever managing the clubhouse.
- **A clubhouse meet needs someone from the clubhouse in it.** When the last roster member leaves, the guests' meet carries on as an ordinary one (`club` goes to `{id:''}`), and the clubhouse opens afresh for the next member who comes.
- **Roles.** Founder, up to four keepers, members. Keepers close or open enrolment, renew the invite, re-roll the name and remove members below them. Only the founder names keepers, hands the house on or retires it. If the founder leaves the roster, the first keeper becomes founder, otherwise the longest-standing member.
- **Tonight's host is separate from the roster.** Hosting passes around as in any meet, preferring higher standing. A host cannot remove someone of higher standing.
- **When two drivers cannot share a meet, it is your own block that moves you.** As in any meet: a driver who has blocked the host cannot be in that host's meet, and a host who blocks a driver removes them. The one difference in a clubhouse is that a host's block cannot move someone of higher standing. If the host has blocked a keeper or the founder, it is the host who steps out, whether that driver is already there or arriving. Three details keep this from hurting anyone it should not:
  - A seat merely held for someone who is away is let go before anyone connected is put out. Its owner takes precedence again when they come back.
  - Hosting cannot be handed to a driver who would have to step straight out.
  - An arrival is given precedence over the host only if they could stay under whoever would host next.
- **Removing someone.** There are two strengths, and neither can be undone by a fresh browser profile:
  - *Tonight.* The host removes a driver (`kick`, or by blocking them). They are out until this meet ends, tonight's invite is replaced, and `club.sealed` becomes true: nobody new is enrolled for the rest of this meet, because the removed driver may hold the clubhouse invite. Members still come and go by the door. Renewing the invite clears the seal. At the next meet they are welcome back as themselves.
  - *For good.* A keeper or the founder sends `club drop`. The device is off the roster and refused from then on, by either code and by tonight's invite, and the clubhouse invite is replaced at once. The door is untouched, and it never admitted anyone who is not on the roster. An operator refusing a device replaces the invites of the clubhouses it belongs to as well.
- **Names.** No typed names. A crew is two words from the callsign lists plus "Crew" (`crewName(seed)`), and a keeper can roll again.
- **The crew wall.** `club.members` lists every member, present or not, with role and the day joined and last seen. `id` is set for members in the room tonight, and for them `alias` and `build` are `null`: draw them from the meet's roster, which is what keeps a Build-Off truck under wraps here too. Members who are away come with the callsign and truck they left with. `tag` is the viewer's own handle for that device, the same one used for mute, block and `club drop`. Blocks apply to absent members in both directions. Only roster members receive the list; a guest of one evening gets the name and size. A plain member's `size` is the number they can see. The wall is sent when it changes for that viewer, not with every roster, and not for garage edits.
- **Stored** per member: device key digest, callsign number, role, the truck they left with, two dates and block handles. One small file per clubhouse, written as soon as the roster or a code changes. Unused for 180 days, a clubhouse is removed; one that nobody but its founder ever joined, after 30.

**Not built:** any persistent crew progress (see long haul in the plan), a crew garage layout, a way to recover membership after a device loses its key other than a keeper letting the new device enrol, and a way to manage a clubhouse without being in its meet.

## Convoy formation

Four times a second the authority looks at the trucks on the road and finds the largest group travelling together: each within 34 m of another, pointing within about 35° of it, within 40 % or 3.2 m/s of its speed, and moving at 2.5 m/s or more. A parked lineup is a meet, not a convoy.

Each driver's convoy is worked out from the trucks that driver can see, so a blocked truck never shapes it, times it or adds a layer, and two drivers either side of a block may each be told about a different convoy.

`convoy.ids` is the group from front to back. `shape` is `file`, `stagger` (alternating sides by 1.8 m or more) or `abreast` (side by side within 7 m nose to tail). `tight` means the gaps are held: 4.5 to 20 m nose to tail, or 2.2 to 7 m side to side. `layers` lists the trucks that have held formation for four seconds: one radio layer each. A truck that drops out keeps its place for 2.5 seconds before it has to earn the layer again. The message is sent when any of that changes and every two seconds while a convoy exists; an empty `ids` means it has dissolved.

The client has no code for this yet. The intended use is the generated radio track that gains a layer per truck in `layers`, and a small formation mark on the HUD. Both are presentation.

## Convoy chord

Every room has a root note, `room.chord`, a MIDI number from 45 to 52. A clubhouse keeps the same one. Each seat owns one voice: `voice(slot, root)` adds 0, 7, 4, 12, 9 or 14 semitones, a stack in which any subset of two to six is consonant (tested). `hertz(midi)` gives the frequency.

When two or more drivers honk within 1.1 seconds the authority sends `chord` with their ids. `full` is true when every connected driver the viewer can see joined in. A viewer never gets a voice they have muted or blocked. The horn itself is still the ordinary `signal`, so a 0.9 client hears horns as before.

The client side is to play each honking truck's own voice instead of the shared horn sample, and to mark a full chord.

## Build-Off

A theme, a few minutes, a lineup, one ribbon each. Phases: `gather` (30 s), `build` (3 min), `show` (75 s), `results` (60 s). The host can move on early with `go`; `build` and `show` also end when every entrant is `ready`.

- **Opt-in.** The host is in. Everyone else sends `join` during `gather`. Fewer than two entrants cancels it.
- **Hidden until the lineup.** During `build`, other drivers' rosters keep showing each entrant's truck as it was when building began. The entrant sees their own edits. At `show` every build is revealed at once. This is done in the roster, so a 0.9 client gets the surprise too.
- **Ribbons.** In `round` mode, the default, each entrant is handed one other entrant's truck (`you.target`) and chooses which of twelve ribbons it deserves. Everyone gives one and everyone gets one. If the giver does not choose, steps out, or has been blocked by or has blocked that driver since the trucks were handed out, a ribbon is drawn for the truck, so nobody goes without. In `free` mode each entrant names any other truck they can see, and a truck can end up with several or none.
- **Results.** `results` is a list of `{from, to, ribbon, drawn}` in shuffled order. `from` is empty for a ribbon drawn on the house's behalf. There is no count, order or winner, and everyone gets the same list less any row naming a driver they cannot see.
- Themes and ribbons are two fixed lists of twelve (`THEMES`, `RIBBONS`), chosen by number. The wording is a first draft for Kiko.

## Secret Santa

Each driver designs another driver's truck, and all the gifts open together. Phases: `gather` (30 s), `design` (4 min), `reveal` (2 min).

- At `design` the authority pairs the entrants so each gives to one and receives from one, never themselves and never across a block. Each santa is told privately who they have (`you.target`). Nobody else can see the pairing.
- A santa uses the existing private design flow on that driver. The authority recognises it, keeps it, and answers `offered` as usual. The latest one sent is the gift. It must be for the truck model the recipient had when designing began.
- At `reveal` each recipient receives their gift as an ordinary private design offer naming their santa, so the 0.9 preview, **Use build** and undo all apply. The offer follows the existing rules: the recipient has to be in the garage on the same truck model, and it expires after 90 seconds. `results` lists every gift as `{from, to, build, elf}` for a gallery.
- A driver whose santa left, ran out of time, or was blocked by them or blocked them after the draw gets a workshop gift: the same truck in new colours (`elf: true`, no sender). It is in `results` only; a 0.9 client cannot be sent an offer without a sender. A blocked santa's design is never delivered, and `you.target` goes empty for a santa who can no longer see their driver.
- A mute is quieter than a block. The gift stays in `results` under the santa's name, so nothing tells the santa, but no private offer from a muted driver pops up.

**Known rough edge:** the offer's 90-second life and same-model rule come from the 0.9 design flow and are tight for a party moment. A reveal screen that reads `results` directly avoids both.

## Meets that warn before they close

A room still ends four hours after it opened, but everyone gets a `notice` ten minutes and one minute before, and the host can send `extend` for another four hours. The 0.9 client shows the notice text as a toast; it has no button for `extend` yet.
