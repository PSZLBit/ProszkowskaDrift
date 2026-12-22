# Glossary

Status: Decided
Last updated: 2026-12-22

Single definition place for domain terms. Use these spellings in code, docs, and UI.

| Term | Definition | Notes |
|------|------------|-------|
| System | The complete hosted setup: phone controllers + Worker and room + host page with the game + display. | — |
| Controller | Phone web page used as a game input device. | One per player; input only, no game rendering. |
| Player | Person holding a controller in a room. | No account. Identified by slot color and `P1`–`P8`; may also show an ephemeral player name (D-65). |
| Player name | Optional display name a player types when joining a hosted room. | At most 12 characters; deleted with the slot or the room; not an identity (D-65). |
| Host | The gamemaster's role and browser page; see Gamemaster and Host page. | Starts, pauses, resumes, resets, and ends rounds; manages slots. Does not play on the host device. |
| Spectator | Person watching the big screen without a controller. | No interaction, no data. |
| Server | The Cloudflare Worker and the room Durable Object that own the room, slots, input validation, reconnects, and host commands. | Separate from the game, which runs in the host page; see ADR-0006. |
| Game | Game module (Phaser 3 + TypeScript, `games/<id>`) that owns simulation, collisions, parking detection, scoring, and rendering. | Trusted for its own room; loaded by the host page (D-51). |
| Display / Screen | TV or monitor connected to the gamemaster's laptop showing the host page. | Whole map visible at once. |
| Session | One room from creation to end, containing zero or more rounds. | Holds transient state only; discarded at the end. |
| Round | One play of a game from Start to its results. | 180 s in Proszkowska Drift; Super Bash Folds and Army Rush define their own (see their files in `02-game-domain/`). |
| Lobby / Ready | Pre-round state in which phones join and receive slots. | Host starts the round from this state. |
| Slot | One of the player places in a room, up to the game's `maxPlayers`. | Assigned by the room; has a color and `P1`–`P8` label. |
| Input event | Real-time controller message with the current value of every control of the pad. | Sent on change, at most 30 Hz, with a 4 Hz keepalive, while playing; validated by the room. |
| Parking task | Assignment to park a car in one target spot. | One per player and round today (MFD baseline); five in the MVP. |
| Target spot | Parking spot currently assigned to one player. | Exclusive among active players; highlighted in the player's color. |
| Time score | Part of the task score that decreases as the player takes longer. | `max(10, 100 - 3 * seconds)`. |
| Precision score | Bonus for center alignment and facing angle. | 0–40 points; see game design. |
| Collision penalty | Point deduction for hitting static environment geometry during a task. | −10 per collision, maximum −30. |
| Attract mode | Animated idle display with title and instructions. | MVP, not implemented; the lobby is shown instead. |
| Minimum Festival Demo (MFD) | Smallest playable scope of Proszkowska Drift for an event. | Four phones, one task, score, reconnect, runbook. Its rules are implemented; the checks on real devices are not recorded. |
| MFD baseline | The Decided game-rule subset for the Minimum Festival Demo: one task per player, a four-spot map, a 180 s round, time/precision/collision scoring, and a minimal display HUD/results. | Implemented (D-63). Full five-task rules remain MVP; see the MFD Baseline in `02-game-domain/game-design.md`. |
| MVP | First complete scope of Proszkowska Drift: five tasks, 24 spots, countdown, attract mode, recovery. | Not implemented; the hosted game has the MFD baseline. See `game-design.md`, Implementation State. |
| Post-MVP | Work explicitly excluded from the first playable version. | Racing, drift, extra task types, a second host device. |
| Disconnect | Loss of a controller connection. | Car stops; slot is reserved; reconnect resumes control. |
| Reconnect | Controller reconnects and reclaims its slot using its player token. | Automatic; no QR or manual code needed. |
| Hosted platform | The runtime (D-49): a hosted backend, a host page in the gamemaster's browser, and phone controllers in the browser. | Replaced the local system at the cutover (D-67); see ADR-0006. |
| Gamemaster | Person who opens the host page, creates a room, shows the QR code, and starts rounds on the hosted platform. | Signs in with an invitation (D-54, D-58). Players have no account. |
| Host page | Web page of the hosted platform that is the game screen and the room owner. | Runs the game module; trusted for its own room only. |
| Room | One hosted game session identified by a room code and owned by one host page. | One Durable Object per room; transient state, deleted at room end. |
| Room code | Short random code (5 characters) that identifies a room in the join URL and QR code. | Not a secret; joining still needs the room to be open. |
| Host token | Random secret that lets the host page resume its room after a reload. | Stored in the host browser only. |
| Player token | Random identifier stored in the phone browser that reclaims a slot after a reconnect. | The room stores only its hash; not personal data. |
| Controller shell | Phone web page opened from the QR code that joins a room and shows the game's controller. | Renders a controller layout or loads a custom controller module. |
| Game manifest | `manifest.json` of a game package: id, version, name, player range, and controller definition. | D-51. |
| Game module | Screen code of a game (`GameModule`) that the host page loads on demand. | D-51. |
| Controller layout | Declarative pad description in a game manifest, built from `button`, `axis-x`, `joystick`, `dpad`, and `slider` controls. | D-51; also the input schema for validation. |
| Custom controller | Game-specific controller module (`ControllerModule`) loaded on demand by the controller shell. | D-51; declares an input schema. |
| Durable Object | Cloudflare compute object with storage and WebSockets; the hosted backend runs one per room. | D-50. |
| Spike | Timeboxed technical experiment allowed to resolve a TBD. | Maximum one week; throwaway code; results documented (D-18). |

## Historical Terms (Do Not Use)

These are not active domain terms. They are kept only to explain the project
history and prevent accidental reuse.

| Term | What it was | Why it is here |
|------|-------------|----------------|
| Device token | Random identifier on a fixed Android tablet that reclaimed its slot in the local system. | Replaced by the player token at the cutover (D-67). |
| Flanki Organizer | Original tournament-management concept, superseded by D-06 on 2026-10-16. | Historical only; old files were removed from the working tree. Kept for traceability. |

## Rules

- Add a new term here before using it in other docs or code.
- Do not redefine a term in another file — link here instead.
- Do not use the historical terms above in new requirements, specs, code, or UI
  without a new decision. They are listed only to explain what the project is
  not.
- Do not move a historical term into the active table without a new decision.
