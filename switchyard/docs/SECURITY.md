# Access boundaries and remaining risks

This is a review of who can do what in Switchyard after the server and networking pass, and of what is still not safe to rely on. It describes the code on this branch. Nothing here has been run on a public address, on a phone, or between two networks.

The short version: a private meet between invited friends is now sound on the server side. Opening this to people who do not already know each other is a product and policy decision that the code cannot make for you. The open items that need an owner's decision are listed under [Decisions for Michael](#decisions-for-michael).

## Who can do what

| Who | How they are recognised | Can | Cannot |
| --- | --- | --- | --- |
| Visitor | Nothing. Any browser that reaches the address. | Load the game files. Open a socket and be challenged. | Learn that any meet, driver or clubhouse exists. Send anything but a proof for the challenge. |
| Device guest | Signs the challenge with a key that never leaves the browser. | Host a meet. Try an invite or clubhouse code (one attempt every two seconds per socket). | Enter without a current code. Act as another device. Use a code after its host renewed it or removed someone. File more than a household's worth of reports, or found clubhouses faster than two and then one every two days, by making new identities: both are counted per visitor. |
| Driver in a meet | A seat in one room, tied to the device key and a reconnect ticket. | Drive their own truck, change their own build, send one of 12 preset signals, offer a design to one driver, mute, block, report, leave. | Set a position, a time or a gate. Send text, sound or pictures. See a driver they have blocked or who blocked them. Read anyone's key, ticket or address. |
| Host | The driver whose id the room names as host. | Everything a driver can, plus: lock joins, renew the code, remove a driver, pass on hosting, set time, weather and the meeting pin, start and end a relay or a garage activity, extend or end the meet. | Read another driver's private design offers. In a clubhouse, remove or keep out anyone of higher standing, or put anyone new on the roster. Stay host while away for more than 45 seconds if someone else is connected. |
| Clubhouse member, keeper, founder | The device key on the stored roster. | Member: enter by the clubhouse door code whenever there is a seat. Keeper: also see and renew the invite, open or close enrolment, remove a member, re-roll the name, and take a seat even in a full meet. Founder: also name keepers, hand the house on, retire it. | A member cannot change the roster or see the invite. Nobody can add another device to the roster: each device opts in by itself, at the founding or with the invite. Nobody can manage a clubhouse from outside its meet. |
| Operator | A shell on the server machine as the account that runs the game. | Read and resolve reports, refuse or allow a device, create, renew and retire clubhouses, see counters. Read everything in the data folder. | Do any of this over the network: there is no admin port, page or message. |
| Reader of the repository | The repository is public. | Read all source, including the server and this document. | — |

Two rules hold everywhere and are tested: the host can always see and manage every seat in their meet, and a block hides two drivers from each other in every list, pose, signal, chord, convoy and activity result.

## What is stored, and where

**In the browser.** The garage, settings, mute and block lists (as opaque handles) in local storage. The device key in IndexedDB, not extractable. The reconnect ticket in session storage for that tab. None of this is uploaded.

**In the server's memory, for the life of a meet.** Each driver's device key digest, callsign number, truck build, seat, position, the last 16 preset signals they sent with times, and who they offered designs to. A short list of the last eight drivers who left, so they can still be reported for 15 minutes. All of it goes when the meet ends.

**On the server's disk, only if the operator sets `SWITCHYARD_DATA`.** Nothing is written otherwise, and the Windows player never writes any.

| File | Holds | Kept |
| --- | --- | --- |
| `reports.jsonl` | Per report: time, one of four fixed reasons, the room's random id, and for both drivers a keyed device handle, callsign number, seat, truck model and paint; for the reported driver, the preset signals they sent in the last ten minutes and a count of design offers to the reporter. | 90 days, then removed by the daily sweep or `admin purge`. Four files of 4 MiB at most. |
| `denied.json` | Device handles the operator has refused, with an optional end date and note. | Until allowed again. |
| `clubhouses/`, one file each | Per clubhouse: its invite and door codes, up to 64 device key digests removed from it for good, and per member the device key digest, callsign number, role, the truck they left with, the day they joined and the day they were last seen, and the block handles they last brought. | Removed after 180 days without a meet, or 30 if nobody but the founder ever joined. |
| `secret.json` | The key that turns a device key digest into the handle used in reports and the deny list. | Until deleted. Deleting it makes old handles unmatchable. |
| `requests/`, `replies/`, `server.alive` | The command line's hand-off to a running server. | Seconds. |

A device handle is a keyed hash, so a copied report cannot be matched against another server. A clubhouse roster is the exception: it has to recognise a returning device and apply its blocks, so it holds the device key digest itself. A device key is created per site, so the same phone has a different identity on a different address anyway, and a digest is not a credential: joining takes the private key, which never leaves the browser. No name, email, account, free text, photo, microphone input or location is collected anywhere. An IP address is used in memory to apply per-visitor limits and is not written to disk unless the operator sets `SWITCHYARD_REPORT_NETWORK=1`, which adds a ten-character keyed hash of each driver's network to reports. That is off by default and is a decision, not a default.

The reverse proxy in front of a public server will have its own access log with addresses. That log is outside this code and belongs in the same retention decision.

## What this pass fixed

Each of these failed on `main` at `98b0a35` and now has a regression test.

- A guest who blocked the host stayed in the room, invisible to the host and unremovable, while the room reported full. Now blocking the host means leaving their meet, and a host change applies the same rule.
- Removing a guest left the invite code valid, so the same person could return from a fresh browser profile. Removal now retires the code.
- A report lived for an hour in memory, could not be read by anyone, and named ids that vanished with the room. It is now a durable record with stable handles, and there is a tool to read it and to act on it.
- One address could take every new-connection token and all 48 sockets. Allowances are now per visitor.
- A resume was refused as "expired" while the server still believed the old socket was alive, which is the normal case when a phone changes network. The driver was dropped to solo. A resume now takes the seat over.
- A device whose tab was discarded was told it was "already connected" until its old seat timed out. Joining again now reclaims the seat.
- If the reply carrying a rotated ticket was lost, the seat was stranded. The ticket that was presented now stays valid until the client speaks on the new connection.
- A full or missing data folder could crash or hang the server. Every write is now guarded; the meet continues and the driver is told truthfully that the report was not kept.

## What two further reviews of this branch found

Before hand-over the branch was reviewed twice by a reviewer with no knowledge of how it was built, each time writing its own probes, and was put through a message fuzz (`test/fuzz.test.mjs`). Everything below was in code this pass had added. Each item is fixed and has a regression test unless it says otherwise.

**The first review, and the fuzz**

- One visitor making fresh identities could use up the whole server's report allowance, so nobody else's report was taken. Reports are now counted per visitor as well, and a refusal spends nothing.
- A driver removed from a clubhouse could return as a new device with the code they already held. A clubhouse now has an invite that is replaced on removal and a separate door that only ever admits the roster. A removal for the evening pauses new enrolments until the meet ends or the invite is renewed.
- A member hosting tonight could keep the founder out of their own clubhouse by blocking them first.
- One visitor could fill the clubhouse table with fresh identities. Founding is counted per visitor, and a clubhouse nobody else joins is let go after 30 days.
- At a Secret Santa reveal, a design from a driver the recipient had blocked after the draw was delivered with that driver's id. It is now replaced by a workshop gift, and a ribbon is never credited across a block either.
- A Build-Off truck that was hidden in the meet was visible on the clubhouse wall.
- An IPv6 /48, which one customer of a hosting company or tunnel broker can hold, counted as 65,536 separate visitors. Everything in one /48 now shares three visitors' worth.
- Pausing repeatedly let a modified client have a few steps integrated outside the real-time allowance. It gained nothing measurable, and it is closed.
- An operator's refusal of a device left the meet's invite unchanged. It is replaced.
- A dropped driver who asked to join another meet and was turned away lost the seat they still had.
- Found by the fuzz: after a reconnect a driver could be left showing a crew wall or activity that ended while they were away. The room object now starts clean at every entry and is told again.

**The second review, of those fixes**

It found no crash, no meet left inconsistent and no leak across a block, and these:

- A guest left behind in a clubhouse meet, or a member with a few guests, could fill its six seats and keep extending it. The founder was then refused, and with no seat could not manage the clubhouse at all. Now a keeper or the founder can always take a seat (the newest arrival of the lowest standing makes room and is told why), and a meet with nobody from the clubhouse left in it stops being the clubhouse's meet.
- The fix for the founder being kept out had gone too far. It could put a connected driver out in favour of a seat held for someone who was away, turned handing a meet on into removing the driver it was handed to, and let an arrival who could not stay put the host out first. The rule is now narrow: it is always your own block that moves you, except that a clubhouse host's block cannot move someone above them. A held seat is let go before a connected driver is, a meet cannot be handed to someone who would have to step straight out, and an arrival is only given precedence when they can stay.
- A device removed from a clubhouse for good could still come to its meets as a guest with tonight's ordinary invite.
- Whoever hosted tonight could put anyone they let in onto the roster. Only drivers present at the founding can now join from inside; everyone else needs the invite from someone who looks after the house.
- An operator's refusal of a device left the clubhouse invites that device knew. They are replaced.
- A meet went on counting against the visitor who opened it after they had left, so someone staying behind could tie up another household's allowance. It now counts against whoever hosts it, and never beyond that visitor's own allowance: a meet that nobody left has room for ends with its host.
- Attempts that were going to be refused still spent the connection rate shared by an IPv6 /48, and by the whole server.
- A driver alone in a meet they had dropped out of, starting a new one from an address that already had its fill, lost the old seat and was refused the new one. They are still refused there, and keep the seat.
- The way a clubhouse request was refused told a guest whether a device was on the roster, and the roster's size told a member that someone on it had blocked them.
- The whole crew wall was sent to every member for each garage edit by anyone present. It now carries a truck only for members who are away.
- Changes to a roster reached disk up to five seconds late, and old reports and unused clubhouses were only trimmed after a full day of running.
- Smaller ones: handing a clubhouse on could make a fifth keeper; the operator's `clubs` command failed on a damaged file; a design offer was answered differently for a truck under wraps, which gave its model away; a convoy that came back into view kept its old start time; handing a meet on did not refresh what the others were shown of an activity; a data folder written by an earlier commit of this branch was not read.

Two things it raised are left as they are, on purpose, and are listed under remaining risks: a removal for the evening ends with the evening, and the IPv6 /48 limit can be used up by someone inside that /48.

The same reviewer then re-ran its probes on the fixed code. Fourteen findings were gone and the new seat, succession and limit rules held under its own fuzzing, but it found that my first version of "a meet counts against whoever hosts it" had no limit, so two addresses could collect all 64 meets by leaving them to each other, which was worse than what it replaced. It also found that a keeper taking a seat could end up in a meet that had just stopped being the clubhouse's, and that a connected guest could be asked to make room while a seat was only being held for someone away. All three are fixed and tested.

A last run on those fixes confirmed that no address can be counted for more than its allowance by any route, and found three side effects of the rule that a meet ends when nobody left has room for it: an arrival could set it off, the ended meet's invite could be left on the books, and inside a full /48 a meet could end although someone there could have taken it. Those are fixed and tested as well. An arrival that would end a meet is now refused before anything is given up.

## Remaining risks

Ordered by how much they should worry you before strangers are let in.

1. **Nobody reviews reports.** They are kept and readable, and a device can be refused in one command. Who reads them, how fast, what earns a refusal and how someone appeals are not decided, and the game says so on the report screen. Until that is staffed, a report is a record, not protection.
2. **A device is not a person.** Clearing browser storage makes a new identity, so a refused or removed person can return as a newcomer wherever a code still admits newcomers. Every removal now replaces the code that person held, which contains this: they need someone to hand them a new one. Only accounts end it, and accounts bring their own duties.
3. **Younger players.** The game has no age question and no parental consent. Its design limits contact to twelve preset phrases, a horn and truck designs, which removes the usual grooming and bullying channels. It still processes persistent identifiers and, on a public server, network addresses. If children are an intended audience, the law in most places treats that as a specific obligation, and it needs advice before any public release.
4. **The public repository.** Anyone can read the server source, which is fine and assumed here. The original game's settings file in the same repository carries its online database address and public keys; whether that is safe depends entirely on that database's own access rules, which this review could not see. The guide calls the project private and there is no license file, so the code is visible but nobody is granted any right to use it.
5. **Per-visitor limits depend on the proxy, and a visitor is an address.** Behind the TLS proxy every connection comes from the local machine. The limits work only if the proxy sets one header with the real address and `SWITCHYARD_VISITOR_HEADER` names it. The server warns at start-up when it is missing. A visitor is one IPv4 address or one IPv6 /64, and one IPv6 /48 shares three visitors' worth. That is loose for someone who holds many IPv4 addresses and tight for a large shared network: a school, or a mobile carrier that puts many phones behind one address, shares ten sockets, six reports and two new clubhouses. It also means someone with a block of IPv6 addresses can use up the allowance of the /48 they are in, which shuts out their neighbours in that /48 and nobody else; there is no way to tell one such subscriber from many. A meet counts against the visitor hosting it, so when a host leaves a meet to drivers whose address already hosts four, that meet ends. Volume attacks, and attacks from many addresses at once, are the proxy's job; this code only stops one visitor starving the rest. Against many addresses the server-wide ceilings still hold, which means such a flood can use up the report and clubhouse allowances for everyone for a while, and over days could push older reports out of the report files. About ten addresses acting together could hold every socket.
6. **One process, no persistence of meets.** A restart or crash ends every meet. Drivers are told and can start again; clubhouses survive. There is no second server to fail over to.
7. **The room server can read everything in a room.** There is no end-to-end encryption. Whoever operates the server sees callsigns, builds, positions and reports. That is the trust a player places in the operator.
8. **A block is pairwise.** A blocked driver can still clear relay gates for the whole crew, and can still be on the same clubhouse roster. The host sees everyone by design.
9. **A full clubhouse meet is full for an ordinary member.** A keeper or the founder can always take a seat, and the newest arrival of the lowest standing makes room. A plain member cannot, so a member who fills tonight's meet with guests keeps other members out until someone who looks after the house arrives. A clubhouse is still managed only from inside its meet.
10. **A removal for the evening ends with the evening.** After the host removes someone from a clubhouse meet, nobody new is enrolled until that meet ends or the invite is renewed. At the next meet the removed driver is welcome back as themselves, and while enrolment is open anyone holding the invite, including an existing member, can add another device to the roster. Removing someone from the crew for good is a keeper's decision (`club drop`), and closing enrolment once the crew is in is what stops spare identities.
11. **A lost device key loses its clubhouse membership.** There is no recovery other than a keeper letting the new device enrol. Garages are saved only in the browser, so the same event loses builds that were not exported.
12. **A modified client.** It cannot move a truck faster than real time, teleport, or claim a gate: the authority integrates reported controls itself and bounds them to the clock. It can drive by script, and it receives the positions of every driver it is allowed to see regardless of distance.
13. **No error reporting beyond the server's own log.** A fault while handling one message closes that driver's connection, and a fault in one meet ends that meet with a plain message; both are printed to the server's error output and counted in `admin status`. Nothing is sent anywhere and nothing alerts anyone. Problems in the browser are not collected at all.
14. **Stale cached clients.** A phone that installed the web app keeps its cached copy until it reloads. Old copies still work, because the new messages are optional, but they do not have the reconnect fixes.
15. **Dependencies and CI.** One runtime package, pinned, installed without install scripts. GitHub's actions are pinned by major version, not by commit.
16. **Clubhouse codes are long-lived.** Both are 60 random bits and guessing is limited to one try every two seconds per socket, so guessing is not the risk; forwarding is. A forwarded invite admits a newcomer only while enrolment is open and until someone who looks after the house renews it. A forwarded door admits nobody who is not already on the roster. The door cannot be changed; a clubhouse whose roster has gone wrong is retired and founded again.
17. **A ban list has an end.** A clubhouse remembers the last 64 devices removed from it for good, and a meet the last 512 removed for the evening. Past that the oldest is forgotten. Each removal replaced the code that person held, so forgetting them does not let them back in by itself.

## Before anyone outside one household plays

- Decide who operates the server and who reads reports, and write that into the report screen text.
- Put the server behind a TLS proxy on the same machine, set `SWITCHYARD_ORIGIN`, `SWITCHYARD_VISITOR_HEADER` and `SWITCHYARD_DATA`, and confirm the start-up output has no warning.
- Have the proxy set the address header itself and strip any copy a client sends, limit connections per address, and keep or discard its access log on purpose.
- Restrict the data folder to the server's account and include it in whatever backup and deletion promise you make.
- Decide the audience. If it includes children, get advice first.
- Run the phone and two-network checks listed in [the verification record](QA-SERVER.md#still-needs-real-phones-and-separate-networks).

## Decisions for Michael

1. Repository visibility, and whether to add a license file or a clear "all rights reserved" notice.
2. Whether the original game's database address and keys should stay in a public repository, after checking that database's access rules.
3. Who reads reports and what the policy is.
4. Intended audience and whether children are in it.
5. Whether to record a hashed network identifier in reports.
6. Retention periods: 90 days for reports, 180 for unused clubhouses and 30 for a clubhouse nobody else joined are placeholders.
7. Whether a keeper taking the newest guest's seat in a full clubhouse meet is what you want. It is built that way so that a founder can never be shut out of their own clubhouse; the alternatives are in the plan.
