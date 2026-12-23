# Runtime Architecture

Status: Implemented
Last updated: 2026-12-23

This document describes the implemented hosted platform. Decisions are recorded
in D-49 to D-66 and [ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md).
Message schemas are in [`protocol.md`](protocol.md). The earlier local
system (Go server, Godot game, Android tablets) was retired at the cutover
(D-67) and survives only in the decision log and ADR-0001 to ADR-0005.

## Overview

```text
 Phone browser                   Cloudflare (free plan)                         Gamemaster browser -> HDMI -> TV
 +------------------------+      +----------------------------------------+     +------------------------------+
 | controller shell       | wss  | Worker: Static Assets (all bundles)    | wss | host app: lobby, QR, players,|
 |  /j/<code>             |----->|  POST /api/rooms -> new room code      |<--->| game picker, kick, start     |
 |  layout renderer       |<-----|  /ws/host/<code>, /ws/play/<code>      |     |  import(game screen module)  |
 |  import(custom module) |      | Durable Object "Room" (one per room):  |     |  Phaser: sim, scoring, HUD   |
 +------------------------+      |  room-core: slots, phases, validation  |     +------------------------------+
                                  |  Hibernation API, alarms, storage      |
                                  +----------------------------------------+
```

A gamemaster signs in, opens the host page, and picks a game. The page is the
game screen (shown on a TV or monitor) and shows a QR code. Players scan it with
their own phones and get the controller the game defines. The room decides who
may join, which slot they own, and whether input is valid. The game simulates
and scores in the gamemaster's browser. Controllers never talk to the host page
directly.

## Components

| Component | Location | Responsibilities |
|-----------|----------|------------------|
| Worker | `apps/worker` | Serves the bundles as Static Assets, creates rooms (`POST /api/rooms`), forwards WebSocket upgrades to the room's Durable Object, gamemaster sign-in with GitHub, invitations, session check, own-account deletion, shell security headers (D-58, D-59, D-64) |
| Room Durable Object | `apps/worker` | One object per room: slots, hashed tokens, phases, kick, input validation against the manifest schema, rate and size limits, alarms for the timers, Hibernation API (D-56, D-57) |
| Room logic | `packages/room-core` | Pure reducer with effects out and a JSON snapshot; no Cloudflare dependency (D-56) |
| Protocol | `packages/protocol` | Protocol v2 types, validators, manifest schema (D-55) |
| SDK | `packages/sdk` | `HostConnection`, `HostSdk`, the reconnecting controller connection, the send-on-change scheduler (D-60, D-61) |
| Theme | `packages/theme` | Colour tokens, fonts, slot colours (D-66) |
| Host page | `apps/host` | Sign-in gate, lobby, QR code, player list, kick, round controls, fullscreen, game screen import, host resume (D-61) |
| Controller shell | `apps/controller` | Join by `/j/<code>`, token, reconnect, layout renderer, custom module loading, wake lock, fullscreen, vibration (D-60) |
| Game | `games/<id>` | `manifest.json`, screen module, optional controller module (D-51); `games/proszkowska-drift` (D-63) and `games/super-bash-folds`, which has the first custom controller (D-68), and `games/army-rush` (D-70) |
| Accounts | Cloudflare D1 | Gamemaster accounts and invitations only (D-54) |

The reasons for the stack are in
[ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md) and
[ADR-0007](../05-architecture-decisions/adr-0007-typescript-cloudflare-pivot.md);
versions are pinned in [`tooling-plan.md`](tooling-plan.md).

## Game Packages

A game is a package `games/<id>` (D-51). It needs no backend code: the room
validates input against the manifest and passes game messages through.

- `manifest.json`: id, version, name, player range, screen module, and the
  controller, either a declarative `layout` or a `custom` module with an input
  schema. The rules are in [`protocol.md`](protocol.md#manifest).
- `GameModule { mount(element, hostSdk), unmount() }`: the screen. `HostSdk`
  gives the room code, the manifest, the players, the room phase,
  `reportPhase`, `toPlayer`, `broadcast`, and room events. `room_state` comes
  again after the host page reconnects, so a game can resend what the gap
  dropped (D-63).
- `ControllerModule { mount(element, controllerSdk), unmount() }`: an optional
  custom pad.

The types are in `packages/sdk/src/types.ts`. Each screen and controller module
is its own lazy chunk, so a phone or host page loads only the selected game.

## Authority and Trust Boundary

- **Worker:** who may sign in as gamemaster, who may create a room or open a
  host socket.
- **Room Durable Object:** the room code, host and player tokens, slot
  assignment, kick, phases, and whether input is valid. It enforces these
  server-side; a controller's UI is never an authorization boundary.
- **Host page:** simulation, collisions, task assignment, scoring, and
  rendering for its own room only. It is a trusted module for its own room; this
  is a deliberate trade-off (ADR-0001, ADR-0006).
- **Controller:** untrusted input source. The room validates slot, ranges,
  rate, and sequence.

## Room Lifecycle

1. A signed-in gamemaster picks a game; the host page calls `POST /api/rooms`
   and receives `{code, hostToken}`. The code has 5 characters from an alphabet
   without ambiguous letters; a collision is retried. `locationHint: "eeur"`
   keeps the object near the team.
2. The host page opens `/ws/host/<code>`, shows the QR code for `/j/<code>`,
   and imports the game's screen module.
3. A phone opens `/j/<code>`, connects to `/ws/play/<code>`, sends `join`, and
   receives `welcome` with its slot, colour, and the game's controller
   definition. The shell renders the layout or imports the custom controller
   chunk.
4. The host starts, pauses, resumes, resets, or ends the round. A game change
   between rounds sends `game_changed`, and the shell swaps the pad without a
   page reload. A player who moves to another slot gets a new `welcome` (D-72).
5. The Worker finds the object by the room code. Sockets use the Hibernation API:
   the role, slot, and token hash of a connection are stored with the socket, and
   room state is in Durable Object storage, because hibernation clears memory.
6. `alarm()` runs the timers: host grace (60 s), empty-room expiry (5 min),
   idle expiry (2 h), and the all-disconnected pause. Room end calls
   `deleteAll()`.

## Data Flow

```text
Controller --input(seq, values)--> Room DO (validates against the inputSchema)
Room DO --validated input(slot, seq, values)--> Host page (game screen)
Host page --phase / feedback--> Room DO --> Controller (status, vibrate)
Host page --room commands (start, pause, kick...)--> Room DO
```

- Controllers send input on change, at most 30 Hz, with a 4 Hz keepalive, only
  while the phase is `playing`.
- The game applies the latest input per player each physics frame. There is no
  client-side prediction.
- The game sends feedback on change (task assigned, task result, phase change),
  not a full state snapshot every frame. `ping`/`pong` uses
  `setWebSocketAutoResponse`, so keepalives neither wake nor bill the object.
- The Worker and the room do not understand map geometry or scoring; they route
  and validate.

## Network and Hosting

- The platform is internet-hosted on `*.workers.dev`; deployment is by
  Cloudflare Workers Builds from `main` (D-53, D-64). Players and the gamemaster
  need internet access; there is no local network requirement and no router or
  tablet setup.
- Phones use Android Chrome or iOS Safari. The gamemaster uses a current desktop
  browser with the TV or monitor as a second display.
- Transport is WebSocket + JSON behind a `Transport` interface in the SDK, so a
  WebRTC data channel can be added later if latency requires it (needs a new
  decision).

## Persistence and Privacy

- Room state lives in Durable Object storage while the room exists and is
  deleted at room end. Scores are transient.
- Cloudflare D1 stores only gamemaster accounts and invitations: the GitHub
  user ID and e-mail address, sessions keyed by a hashed cookie id (D-54, D-57).
  Players never have accounts, and no room or score data is written to D1.
- Player tokens are random identifiers kept in the phone's `localStorage` and
  stored hashed in the room. An optional player name (D-65) lives in room state
  only.
- Logs are diagnostics only. Do not log personal data; truncate tokens.

## Failure and Recovery

| Failure | Behavior |
|---------|----------|
| Phone disconnects | The car stops; the slot is reserved; the shell reconnects with capped backoff and resumes if the round is still running |
| All phones disconnect | The round pauses (D-24); the host resumes, resets, or ends |
| Host page reloads | The host resumes its room from `sessionStorage` with the host token within the 60 s grace |
| Host page lost for longer | The room ends; players see the room closed |
| Room unreachable | The host page checks `/api/me` and offers Leave room (D-62) |
| Free-plan quota spent | Requests fail until 00:00 UTC; fallback is Workers Paid with no code change (D-64) |

## Performance Budget

| Metric | Target | Measured in |
|--------|--------|-------------|
| Display frame rate | 60 FPS on the host laptop | H7 measurements, `testing.md` |
| Controller input rate | at most 30 Hz, 4 Hz keepalive | `packages/sdk` tests |
| Input-to-visible response | ≤100 ms (D-23) | H7 measurements, `testing.md` |
| Players | up to 4 for Proszkowska Drift (manifest) | e2e test and rehearsal |

Free-plan budget (Cloudflare docs, 2026-12-15): 100,000 Durable Object requests
per day; incoming WebSocket messages count 20:1; outgoing messages are free;
13,000 GB-s of duration per day.
Four players at a constant 25 Hz are about 18,000 requests per hour, so
send-on-change input, the ping auto-response, and change-only host feedback keep
a session well under the budget. If a budget is missed, record a new decision
before changing transport or architecture.

## Open Architecture Items

Owners and next steps are in the decision log's
[Open TBD and Validation Items](../05-architecture-decisions/decision-log.md#open-tbd-and-validation-items).

- Free-plan quota and latency over the internet, measured on real phones.
- Player names (D-65) in the Proszkowska Drift scoreboard and results.
