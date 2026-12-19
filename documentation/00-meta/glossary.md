# Glossary

Status: Draft
Last updated: 2026-12-20

Single definition place for domain terms. Use these spellings in code, docs, and UI.

| Term | Definition | Notes |
|------|------------|-------|
| System | The complete local setup: controllers + server + game + display. | — |
| Controller | Android tablet app used as a game input device. | One per player; input only, no game rendering. |
| Player | Person holding a controller in a session. | No account. Identified by slot color and `P1`–`P4`; on the hosted platform may also show an ephemeral player name (D-65). |
| Player name | Optional display name a player types when joining a hosted room. | At most 12 characters; deleted with the slot or the room; not an identity (D-65). |
| Host | Person operating the server laptop and the display. | Starts, pauses, resumes, resets, and ends rounds; manages slots. Does not play in MVP. |
| Spectator | Person watching the big screen without a controller. | No interaction, no data. |
| Server | Go process that owns the session, slots, input validation, reconnects, and host commands. | Separate from the game process; see D-22. |
| Game | Game module (Godot 4 today; Phaser 3 + TypeScript proposed in D-43) that owns simulation, collisions, parking detection, scoring, and rendering. | Trusted local process; swappable behind the protocol. |
| Display / Screen | TV or monitor connected to the server laptop showing the game. | Whole map visible at once. |
| Session | One server run from startup to shutdown, containing zero or more rounds. | Holds transient state only; discarded at the end. |
| Round | One timed parking time attack followed by a results screen. | Initial MVP length: 180 s. |
| Lobby / Ready | Pre-round state in which tablets connect and receive slots. | Host starts the round from this state. |
| Slot | One of the four player places in a session. | Assigned by the server; has a color and `P1`–`P4` label. |
| Device token | Random identifier stored on a tablet and used to reclaim its slot after a reconnect. | Not a name, account, or personal profile. |
| Input event | Real-time controller message containing steering and throttle values. | Sent at 20–30 Hz while playing; validated by the server. |
| Parking task | Assignment to park a car in one target spot within the task time window. | Five per player per MVP round. |
| Target spot | Parking spot currently assigned to one player. | Exclusive among active players; highlighted in the player's color. |
| Time score | Part of the task score that decreases as the player takes longer. | `max(10, 100 - 3 * seconds)`. |
| Precision score | Bonus for center alignment and facing angle. | 0–40 points; see game design. |
| Collision penalty | Point deduction for hitting static environment geometry during a task. | −10 per collision, maximum −30. |
| Attract mode | Idle display state with title, instructions, and a start prompt. | Used between groups at the festival. |
| Minimum Festival Demo (MFD) | Smallest playable scope acceptable for the festival stand. | Four tablets, one task type, score, reconnect, runbook. |
| MFD baseline | The Decided game-rule subset for the Minimum Festival Demo: one task per player, a four-spot map, a 180 s round, time/precision/collision scoring, and a minimal display HUD/results. | Full five-task rules remain MVP; see the MFD Baseline in `02-game-domain/game-design.md`. |
| MVP | First complete playable scope: five tasks, precision, results, attract mode, recovery. | Not implemented yet. |
| Post-MVP | Work explicitly excluded from the first playable version. | Racing, drift, extra task types, web host panel. |
| Local network | Same-site network shared by controllers, server, and display. | No internet play for MVP. |
| Disconnect | Loss of a controller connection. | Car stops; slot is reserved; reconnect resumes control. |
| Reconnect | Controller reconnects and reclaims its slot using its device token. | Automatic; no QR or manual code in the normal flow. |
| Hosted platform | Planned runtime (D-49): a hosted backend, a host page in the gamemaster's browser, and phone controllers in the browser. | Replaces the local system at cutover (H8); see ADR-0006. |
| Gamemaster | Person who opens the host page, creates a room, shows the QR code, and starts rounds on the hosted platform. | Replaces the Host role at cutover. No account. |
| Host page | Web page of the hosted platform that is the game screen and the room owner. | Runs the game module; trusted for its own room only. |
| Room | One hosted game session identified by a room code and owned by one host page. | One Durable Object per room; transient state, deleted at room end. |
| Room code | Short random code (5 characters) that identifies a room in the join URL and QR code. | Not a secret; joining still needs the room to be open. |
| Host token | Random secret that lets the host page resume its room after a reload. | Stored in the host browser only. |
| Player token | Random identifier stored in the phone browser that reclaims a slot after a reconnect. | Replaces the device token at cutover; not personal data. |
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
| Flanki Organizer | Original tournament-management concept, superseded by D-06 on 2026-10-16. | Historical only; old files were removed from the working tree. Kept for traceability. |

## Rules

- Add a new term here before using it in other docs or code.
- Do not redefine a term in another file — link here instead.
- Do not use the historical terms above in new requirements, specs, code, or UI
  without a new decision. They are listed only to explain what the project is
  not.
- Do not move a historical term into the active table without a new decision.
