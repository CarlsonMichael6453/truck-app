# Plan to settle with Kiko: convoy chord, long haul, spotter and winch, tailgate meetup

Michael asked for these four to be planned, not built, with the release blockers first. This is a starting point for that conversation: what each one needs, where the hard part is, what order makes sense, and the questions only Kiko and Michael can answer. Nothing below is implemented unless it says so.

One principle runs through all of it, because it is easy to lose: **a friendly truck club, not a competitive grind.** Concretely, for every feature here: nothing is ranked or counted against another driver, nothing unlocks, nothing is lost by missing a night, and every activity is something a crew does together that a driver can walk away from.

## Where things stand

| Idea | Rules and server | Presentation | State |
| --- | --- | --- | --- |
| Clubhouse | Done | None yet; entering works from the 0.9 Crew sheet | Usable today by an operator-made code |
| Convoy formation and radio layers | Done | None | Waiting on sound and a HUD mark |
| Convoy chord | Done | None | Waiting on sound |
| Build-Off, Secret Santa | Done | None; santa gifts arrive through the 0.9 design offer | Waiting on screens |
| Long haul | Not started | Not started | Needs the decision below first |
| Spotter and winch | Not started | Not started | Needs new driving rules |
| Tailgate potluck | Not started | Not started | Small, once two choices are made |

Details of the done column are in [CLUB.md](CLUB.md).

## 1. Convoy chord

**What exists.** A root note per room, a voice per seat, chord detection when horns land together, and formation tracking with a "layer" per truck that holds its place.

**What it needs.** Sound: each truck's horn at its own pitch, and a generated radio track that gains a layer per truck in formation. The second is the interesting part. A sketch: a slow loop in the crew's key where layer one is a bass pulse, two a pad, three a plucked figure, four a counter-line, five and six percussion and a high shimmer; `tight` formation opens a filter; the pattern is derived from the crew's seed so each crew has its own tune.

**Questions.**
- Who owns sound? It is not in Astra's list. The pattern generator is pure logic and could be shared code with tests; the Web Audio graph is client work either of us could do.
- Should the radio play for a driver who is not in the convoy but nearby, more quietly?
- Is a full chord just a nice moment, or does it do something small, such as a photo-worthy flash of every truck's lights?

**Size.** Small for horn voices. Medium for the generated track, mostly tuning by ear.

## 2. Long haul

A crew's ongoing road trip: each session a 15-minute leg through a newly generated region, ending at a camp where the next session starts.

**The hard part is the world, not the trip.** Today there is exactly one map. `shared/roads.mjs` builds its roads, terrain, structures and seeded props as module-level constants the moment it is loaded, and the driving model, the authority, the route logic and every scenery module in `client/art` read them directly. A generated region means the world has to become a value that can be made from a seed, handed to the driving model and swapped between legs.

**Proposed order.**
1. **Make the world a parameter, changing nothing a player can see.** `roads.mjs` exports a `world(seed)` and the current coast becomes world zero. The driving model takes a world. The recorded physics fixtures must pass untouched, which is exactly what they are for. This is shared-logic work and touches the art modules only where they import the map.
2. **A generator for roads and ground.** One or two ribbons from a start camp to an end camp, about 8 to 10 km for 15 minutes of relaxed driving, with terrain, surfaces and the seeded trees and rocks that already exist. Rules to test: the road never enters water, never self-intersects, has no bend tighter than the tightest on Cedar pass, and both camps have room for six trucks.
3. **The trip record,** kept in the clubhouse: leg number, the seed of the current region, the crew's total distance. Arriving at camp with at least two of the crew present closes the leg. Nobody is ahead of anybody: a member who missed a leg starts the next one at camp with everyone else.
4. **Camps and regions as art.** Biomes, landmarks, the camp itself. This is Astra's, and it is most of what will make a leg feel like somewhere.

**Questions.**
- Is the trip a line (always onward) or can a crew revisit a region they liked? Revisiting needs only the seed.
- One region style first, or several biomes from the start? Each biome is art.
- What marks a leg besides arriving: a group photo at camp added to the crew's album would fit and uses what exists.
- Does long haul need a clubhouse? It needs somewhere to keep the trip. A clubhouse is the natural home.

**Risks.** Step 1 is the widest change in the codebase and overlaps Astra's files, so it wants to be done in one agreed window, not alongside art changes to the same modules. Generated roads are also where the building-collision issue below would show most.

**Size.** Large. Step 1 alone is medium and worth doing early because it unblocks everything else.

## 3. Spotter and winch

One driver crawls a rock garden while a friend spots with preset calls, and a stuck truck calls the crew for a winch.

**What is missing.** The driving model is a planar bicycle model with a grip cap and a slope force. Terrain height tilts the truck visually but nothing can catch an axle, and there is no "stuck". A rock garden needs a small set of new rules, not a physics rewrite:

- **A crawl zone** with marked lines. On the line and slow, the truck climbs. Off it or too fast, a wheel "hangs": speed is pulled to zero and the truck is stuck until it backs off carefully or is winched.
- **Spotter calls** as their own tiny vocabulary: left, right, straight, stop, easy, good. A separate message from the twelve signals, sent only to the driver being spotted, so it cannot be used to pester the whole room and the horn's place in the signal list does not move.
- **Winch.** A truck parked within about 15 m and facing a stuck one offers a line; the stuck driver accepts; the authority pulls the stuck truck toward it over a few seconds. Both agree, so it cannot be used to drag someone who did not ask.

**Questions.**
- A dedicated place on the map, or generated rock gardens along a long-haul leg? The second is the better game and depends on item 2.
- Does the spotter get a special camera or marker? That is presentation, and it is most of the fun.
- Should getting stuck ever happen outside a crawl zone? Suggest no: surprise punishment is not friendly.

**Notes.** New driving rules change the recorded fixtures; that is expected and is one command. The winch front bumper already exists as a build option and could be required, or merely make the pull quicker; making it required would be the first part in the game that does something, which is a real change of character. Suggest "quicker", never "required".

**Size.** Medium for rules and server. Medium for presentation.

## 4. Tailgate potluck

What each truck carries in the bed does something at a meet: a grill, speakers, a projector, a bonfire kit.

**Two choices decide the cost.**

1. **Where the item lives.** A new build field would be the 37th, and the build is checked as exactly 36 fields by the save file, the picture cards' punch strip and the wire. That is a format migration in three places. The cheap alternative: the item is **not part of the build**. It is a per-driver choice kept with the player's settings and sent to the room like the lights are. Cards, saves and designs stay as they are. Recommended.
2. **Tailgates are not shared today.** Dropping the tailgate is a local toggle in the garage. A meetup needs it to be a small shared flag, like lights.

**Shape.** When two or more trucks are parked within about 12 m with tailgates down, the authority calls it a tailgate and tells each driver what is there. Items combine rather than stack: grill and speakers make a cookout, a projector at blue hour or midnight makes a film night on the nearest wall, a bonfire kit gives light and a place to gather, and each extra truck adds a string of lights. Nothing is needed to take part; a truck with an empty bed is still at the party.

**Questions.**
- The first four items are named. Is the list fixed and small, like signals, or does it grow?
- Should a tailgate be able to happen in the garage as well as at the pier?
- Does anything persist? Suggest only the photo.

**Size.** Small for rules and server. The items themselves are art.

## Decisions on what is already built

- **Ribbons.** Built as `round` by default: everyone is handed one truck to ribbon, so nobody is left out and it cannot become a popularity vote. `free` exists if you prefer it.
- **Themes and ribbon names.** Twelve of each, first drafts, in `shared/activities.mjs`.
- **Secret Santa's fallback.** A driver whose santa did not finish gets a workshop gift. Confirm that is better than nothing.
- **Relay gates.** A gate still counts when the fastest driver clears it alone. For a club, "the gate counts when half the crew are through or close behind" may suit better. It is a few lines on the server once you choose.
- **Timings.** Three minutes to build, four to design, 30 seconds to gather. Guesses until people play.
- **Removing someone from a clubhouse.** Built with two strengths. Tonight's host, who may be any member, can remove a driver for the evening, which also pauses new members for that meet. A keeper or the founder can remove them from the crew for good, which replaces the invite. Confirm that a plain member hosting should have the first and not the second.
- **A full clubhouse meet.** Six seats a night, first come first served, and a clubhouse can only be looked after from inside its meet. A second review showed what that allowed: anyone could fill the six seats, keep the meet open and shut the founder out of their own clubhouse for as long as they liked. So it is now built that a keeper or the founder always gets a seat, and the newest arrival of the lowest standing (a guest before a member) makes room and is told why. That is safe but not especially friendly: a founder arriving late bumps a friend without having meant to. The alternatives are a seat always kept free for someone who looks after the house, asking before taking a seat (which needs a screen), or managing the roster from outside a meet. Say which you want.
- **Who sees the crew wall.** Built so only members get the list of who belongs and when they were last in; a guest for the evening sees the crew's name and size. Say if guests should see more.

## Also found, not yet done

These came from the review and are not part of the five items in this pass.

- **Building collision.** Buildings are blocked by a grid of circles, so the solid area sticks out 1.6 to 4.4 m past some walls and leaves gaps of up to 1.9 m in others. The fix is to test trucks against each building's actual rectangle. It is shared driving code, so it changes behaviour identically for the browser and the authority and updates the fixtures. It should be done with Astra, because the walls she draws come from the same list.
- **Leaving a relay by accident.** On the road, the garage action (controller B, the G key and the on-screen button) leaves at once in a meet, and takes a rider out of a relay. Solo already asks first. The condition is one line in `client/actions.mjs`; see the handoff.
- **Meets do not survive a restart.** A graceful restart could write the rooms out and read them back so drivers resume. Worth doing before any hosted pilot that will be redeployed while people play.
- **No cloud save.** Garages live in the browser. A clubhouse could hold a member's exported builds; that is a product decision about what the server keeps.
