# Runtime Architecture

Status: Decided
Last updated: 2026-12-19

This document describes the MVP runtime. Decisions are recorded in D-21, D-22,
D-24, ADR-0001, ADR-0002, and ADR-0003. Message schemas are in
`06-development/protocol.md`.

## Overview

```text
┌──────────────────────┐        WebSocket + JSON        ┌──────────────────────┐
│ 4 Android tablets    │  ws://<laptop-ip>:8080/ws/...   │ Go server            │
│ minimal Kotlin app   │ ─────────────────────────────► │ session, slots,      │
│ input + feedback     │ ◄───────────────────────────── │ validation, host,    │
└──────────────────────┘                                │ supervision          │
                                                        └──────────┬───────────┘
                                                                   │ localhost
                                                                   │ WebSocket + JSON
                                                        ┌──────────▼───────────┐
                                                        │ Godot 4 game         │
                                                        │ map, physics, score, │
                                                        │ HUD, fullscreen      │
                                                        └──────────┬───────────┘
                                                                   │ HDMI
                                                        ┌──────────▼───────────┐
                                                        │ TV / monitor         │
                                                        └──────────────────────┘
```

The host uses keyboard shortcuts in the Godot window. Godot sends host requests
to the server; the server validates them and broadcasts the resulting command.
The game never accepts controller input directly, and controllers never render
or simulate the game.

## Components

| Component | Process | Responsibilities |
|-----------|---------|------------------|
| Controller | Kotlin app on each tablet | Connect, authenticate with device token, send input, display task/score/time/state, reconnect. The API 19 scaffold and WebSocket client are merged (#63); production work is #48 |
| Server | Go binary on laptop | Session state, slots, colors, input validation, heartbeats, reconnect, host authority, optional game supervision, logs. Sprint 0 slice implemented in `server/`; game-only supervision is implemented (PR #59, D-37); server restart and launcher remain later work
| Game | Godot 4 on laptop | Map, car movement, environment collisions, parking detection, scoring, HUD, attract/results, fullscreen display. Current state: one game connection, four slot-keyed cars, MFD task assignment and parking detection (#46, merged); demo parking-lot tilemap plus MFD timer, scoring, HUD, and results (#47, this branch) |
| Display | TV/monitor | Shows the game only; no host UI in MVP |
| Router/hotspot | Dedicated local network | Connects tablets and laptop; no internet dependency |

Controller implementation status (2026-11-10): `controller-android/` is an API
19 app — `minSdk 19` / `targetSdk 19`, landscape, one plain-Views `Activity`,
keep-screen-on, platform Holo theme — built with AGP 9.4.1 and AGP built-in
Kotlin. Per D-20/ADR-0002 it has no Compose and no AndroidX; dependencies are
JUnit for local unit tests and OkHttp 3.12.x for the WebSocket client. The
controller WebSocket spike is promoted after cleanup (D-35) and merged in
PR #63. It implements `connect` to `/ws/controller` (a bare host address is
expanded to that path), the `hello` device-token handshake, `input` at 25 Hz
while the phase is `playing`, a 2 s application `ping` with a bounded pong
watchdog, and reconnect with capped exponential backoff. A duplicate token is
reported as `token_in_use` and retried; `auth_failed` stays permanent.
`game_unavailable` keeps the socket open and the following `attract` phase
gates input. Host-JVM tests use OkHttp MockWebServer as the fake server and an
injected scheduler and clock for deterministic timing. Real-tablet validation is
still pending; the production controller is issue #48 and the spike evidence is
issue #11.

## Server Slice

Issue #12 scaffolded the server on 2026-10-21. It is a Go 1.23 module,
`github.com/PSZLBit/ProszkowskaDrift/server`, using
`github.com/coder/websocket` v1.8.15. The library choice is provisional until
the Sprint 0 spikes finish.

- `/ws/controller` accepts controller connections on the configured listen
  address (default `:8080`).
- `/ws/game` accepts only loopback connections and requires the per-launch game
  token as `?token=<value>` or the `X-Game-Token` header.
- The server owns slots, colors, device-token reconnect, input range/sequence/
  rate validation, controller heartbeats, and a minimal phase path for
  `start`, `pause`, `resume`, `reset`, `end`, and `kick`.
- A server tick loop (250 ms) enforces the controller idle timeout, the
  all-disconnected pause (10 s grace), and game heartbeat monitoring. Writing
  is serialized per connection through a bounded queue. Broadcasts close a
  connection that stops draining, but control messages can still be dropped and
  the `slow_client` reason is unreliable (#25).
- Session boundaries are enforced server-side: `host_denied` answers rejected
  host requests, a kicked device token is blocked for the session, host `end`
  clears slots and closes controllers gracefully, and `/healthz` reports
  phase, open controller connections, and game readiness.
- Session state is in memory. Device tokens are never forwarded to the game.
- `cmd/fakecontroller` and `cmd/fakegame` provide manual end-to-end checks. The
  protocol details and current deviations are in `06-development/protocol.md`.

This slice does not restart the server or provide the festival launcher
(the game heartbeat closes a silent game connection already; game-only
supervision, per-launch token rotation, and restarts are implemented in the
optional Go supervisor, PR #59 / D-37; server restart and launcher remain
S0-07), assign tasks, score, implement late join, or provide a production
controller UI. Those remain later sprint items.

## Planned Platform Change (D-49 to D-52, Decided)

On 2026-12-15 the team decided to turn the system into a hosted web platform
([ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md)). A
gamemaster opens the host page in a browser; the page is the game screen and
shows a QR code. Players join with their own phones and get a web controller
chosen for the selected game. The backend becomes a TypeScript Worker with one
Durable Object per room on the Cloudflare free plan, and it owns rooms, tokens,
slots, phases, kick, and input validation. The game still simulates and scores
in the browser (Phaser, D-43), now in the host page. The Android tablets,
`controller-android/`, the Go server, and the supervisor are retired at the
cutover (H8). Until then, this document describes the implemented local system.
Phases, repository layout, and reuse map:
[`hosted-platform-plan.md`](hosted-platform-plan.md). Wire contract (Decided,
implemented in `packages/protocol`): [`protocol-v2.md`](protocol-v2.md).

## Planned Game Client Change (D-43, Decided)

The team decided to move the game client from Godot 4 to Phaser 3 + TypeScript
in a fullscreen browser page (ADR-0005). Until the migration cutover (P8) lands,
the sections below describe the implemented Godot client. Under the decision, the server's
supervisor (D-37) starts and watches the chosen host shell instead of Godot, and
the bundle is served by Go or a separate static server (open item). The WebSocket
protocol, slot rules, and server authority do not change. Migration phases and
module map: [`phaser-migration-plan.md`](phaser-migration-plan.md).

## Game Scaffold

The S0-05 spike was promoted to the production `game/` scaffold (D-32) on
2026-10-26; issue #13 tracks the remaining target-laptop/TV evidence. It is a
Godot 4.7.2 project with:

- One `/ws/game` connection owned by the `ServerInput` node. The server replaces
  the previous game connection, so there is one connection for the whole game,
  not one per car.
- A slot-keyed input store (slots 1–4) with a 500 ms per-slot timeout, sequence
  filtering, and a clear path for `player_left` and `kick`. One car stopping or
  leaving does not stop the others.
- Protocol validation before play: the envelope is required, and
  `game_hello.protocolVersion` plus `config` ranges are checked before
  `game_ready` is sent. Invalid values close the connection instead of starting
  a partially configured round.
- A token from the launcher/configuration. `PD_GAME_TOKEN` is the development
  path; no token is committed. S0-07 will inject a per-launch token.
- Fatal handling for `auth_failed`, `kicked`, and `protocol_mismatch` (stop
  reconnecting) and exponential reconnect backoff from 1 s to 30 s for other
  disconnects.
- Host keys `Enter` (start/resume), `P` (pause/resume), and `R` (reset) that
  send `host_request`. `Q` exits the local game process without a server
  request. `dev_auto_start_round` is development-only and defaults to `false`.
- `game/scenes/main.tscn`: MFD tilemap instance (`mfd_tilemap.tscn`), four
  cars on MFD spawns (slots 1–4), the task manager, and the
  HUD, configured for a 1920×1080 fullscreen window.
- `game/tilesets/` (generated, gitignored): `parking_lot.tres` is built from the
  committed placeholder sheets by `game/tools/build_parking_lot_tileset.gd` (via
  `ParkingLotTilesetBuilder`); `parking_lot.local.tres` is also built from the
  purchased sheets when they are installed and is preferred by the map only
  when the purchased sheets are present and the file loads (a stale local
  TileSet is ignored). The demo map regenerates the committed-path TileSet on
  demand when it is missing. The
  map shows a 40×22 lot with a kerb, plain ground, four parking bays, four
  boundary collision shapes, and spawn/bay markers; it is a tileset demo and the
  base for #46, not final map geometry. All source tiles are available on the
  grid; RPG Maker autotile rules and per-tile collision polygons are not
  converted yet.
- `game/scenes/map/mfd_tilemap.tscn` plus `game/scripts/mfd_tilemap.gd`: the
  MFD visual map for `proszkowska-mfd-1` (D-40). It paints the 40×22 lot
  (kerb, ring road, lot, corner grass islands, four 2×3 bays) from the
  generated placeholder TileSet at runtime, with spawns, bays, walls, and
  planters matching `mfd_map.gd`. No TileSet is committed (D-34, D-39);
  detection stays authoritative and `TargetSpot` beacons highlight targets.
  the playable scene (`MfdTilemap` instance in `game/scenes/main.tscn`). Six
  speed-bump strips on the ring road slow a fast entry to a crawl, kick the
  heading to a random side, and count one hit (D-41).
- `game/scenes/ui/hud.tscn` plus `game/scripts/hud.gd`, `round_clock.gd`, and
  `score_model.gd`: the MFD HUD, server-driven round timer, MFD scoring, and
  results overlay (#47). The round starts on the accepted host command, the
  timer drives expiry and early finish, and results list every active player;
  all are covered by headless tests including a tree-attached round lifecycle.
- `game/tests/run_tests.gd`: headless tests for protocol parsing, config
  validation, slot input/timeout, car movement, scene structure, the
  parking-lot TileSet and demo map, the MFD tilemap, the round clock, MFD
  scoring, the HUD scene, the full round lifecycle, and project settings.
  CI runs the same commands in `.github/workflows/game.yml`.

The scaffold does not implement final map geometry. MFD tasks, parking
detection, scoring, timer, HUD, and results are implemented (#46, #47); the
MVP adds five tasks, auto-skip, finish bonus, and controller feedback. The
target laptop/TV run, readability, FPS, and input-to-visible measurements
remain in issue #13 until recorded in `06-development/testing.md`.

## Authority and Trust Boundary

- **Server authority:** who may connect, which slot they own, whether input is
  valid, whether a round may start/pause/reset/end, and whether a slot is kicked.
- **Game authority:** simulation, collision response, parking detection, task
  assignment, scoring, and rendering. The game is a trusted local process; this
  is a deliberate trade-off for MVP speed (ADR-0001).
- **Controller:** untrusted input source. The server validates slot, ranges,
  rate, and sequence. The controller UI is never an authorization boundary.
- No remote clients, no internet exposure, no account system. The laptop is the
  trust anchor.

## Process Model and Supervision

1. The host starts the server (Go binary or festival launcher).
2. The server loads configuration: port, bind address, Godot executable path,
   round defaults, log path.
3. The server starts Godot with a per-launch game token and the local WebSocket
   URL.
4. Godot connects to `/ws/game`, sends `game_ready`, and enters `Attract`.
5. Tablets connect to `/ws/controller`, send `hello`, and receive slots.
6. The host starts a round from Godot. Godot sends `host_request`; the server
   validates and broadcasts `host_command`.
7. During play, controllers send input to the server; the server validates and
   forwards it to Godot. Godot sends task/score/phase updates back through the
   server.
8. On game exit or crash, the server restarts Godot and returns to `Attract`.
   The current round is lost.
9. On server exit, the festival launcher restarts the server and game. Tablets
   reconnect automatically.

Development mode may run Go and Godot in separate terminals; the festival mode
must use the supervisor/launcher so a crash does not require a developer. The
Sprint 0 server slice and game scaffold implement the game/session sides of
steps 4–7. Game-only process supervision is now implemented in the optional Go
supervisor (`server/internal/supervisor`, enabled with `--game-binary`): it starts
Godot with a per-launch token and restarts it after an unexpected exit, returning
the session to `Attract`. The development token can still be supplied manually in
development mode. Server restart (step 9) and the festival launcher/wrapper remain
future work (M3 runbook, #50).

## Data Flow

```text
Controller --input(seq, steer, throttle)--> Server
Server --validated input(slot, seq, steer, throttle)--> Game
Game --task/score/phase feedback--> Server
Server --task/score/phase--> Controller
Game --fullscreen render--> Display
Host keyboard --> Game --host_request--> Server --host_command--> Game
```

- Controllers send input at 20–30 Hz while `Playing`.
- The game applies the latest input per player each physics frame.
- No client-side prediction in MVP.
- The game sends feedback on change (task assigned, task result, phase change),
  not a full state snapshot every frame. This keeps the protocol small.
- The server does not need to understand map geometry or scoring; it routes and
  validates.

## Network Topology

- Dedicated Wi-Fi router or laptop hotspot. Do not rely on venue Wi-Fi.
- Laptop uses a stable local address (static IP or DHCP reservation).
- Tablets use DHCP reservations or a fixed address pool.
- 2.4 GHz is the compatibility baseline for the old tablets; use 5 GHz only if
  all four tablets support it.
- Disable AP/client isolation on the router.
- No internet required. If the router provides internet, it is irrelevant and
  should not be required by the game.
- Allow the server port (default `8080`) through the laptop firewall on the
  private network only.

## Persistence and Privacy

- All session and score state is in memory (D-25).
- No database, no accounts, no player names, no photos.
- Device tokens are random identifiers stored on the tablet; do not use Android
  ID, serial number, or account data.
- Logs are local diagnostics only. Do not log personal data; truncate tokens.
- Optional event scores are anonymous and in-memory; clear them between groups.

## Failure and Recovery

| Failure | Behavior |
|---------|----------|
| Tablet disconnects | Car stops; slot reserved; controller reconnects and resumes if the round is still running |
| All tablets disconnect | Round pauses after 10 s; host resumes, resets, or ends |
| Game crashes | Server restarts Godot; returns to `Attract`; current round lost |
| Server crashes | Launcher restarts server and game; tablets reconnect; current round lost |
| Router/Wi-Fi fails | No play until network returns; use the runbook's hotspot fallback |
| TV/monitor fails | Switch to the backup monitor; game keeps running |
| Tablet battery dies | Keep tablets plugged in; replace with spare if available |

## Packaging and Deployment

- `server/`: Go binary, config file, logs directory.
- `game/`: Godot export (Windows and/or Linux, decided by the laptop OS) while
  Godot is the client. Proposed (D-43): a static Vite bundle served to a
  fullscreen browser page; see `phaser-migration-plan.md`.
- `server/ops/`: optional launch wrapper around the Go server. The MVP
  supervision path is the in-process Go supervisor (`--game-binary`); a shell
  wrapper may still orchestrate the server binary itself. It stays inside
  `server/` to respect the D-07 layout.
- Development: separate commands for Go and Godot, documented in the root
  `README.md` and `06-development/workflow.md`.
- Festival: one folder, one launch action, fullscreen, no developer tools.
- Version and build info visible in a diagnostics screen/log, not in the player
  UI.

## Performance Budget

| Metric | Target | Measured in |
|--------|--------|-------------|
| Display frame rate | 60 FPS | #13 and playtests |
| Controller input rate | 20–30 Hz | #14 |
| Input-to-visible response | ≤100 ms | #14 |
| Players | 4 | #49 and rehearsal |
| Setup time | <15 min | #50 |

If the budget is missed, record a new decision before changing transport,
engine, or architecture. Do not silently add prediction, UDP, or a new runtime.

## Open Architecture Items

Owners and next steps are also recorded in the decision log's
[Open TBD and Validation Items](../05-architecture-decisions/decision-log.md#open-tbd-and-validation-items).

- WebSocket libraries: the Go slice uses `github.com/coder/websocket` v1.8.15;
  the controller uses OkHttp 3.12.x (D-35, merged in PR #63). Confirm both in
  the architecture and on API 19. Owner: TracerDS + GreenDude5; #11/#48.
- Process supervisor implementation: decided as the in-process Go supervisor
  (D-37); a shell wrapper remains optional for launching the server binary.
  Owner: GreenDude5; #15 (PR #59).
- Windows vs Linux festival laptop. Owner: ZofiaDan; #49/#50.
- Router model and static-IP plan. Owner: ZofiaDan; #49/#50.
- Final map data format and task/target scene structure. The MFD map data, exclusive assignment, parking detection, and on-map beacons landed in #46 (`game/scripts/mfd_map.gd`, `task_manager.gd`, `target_spot.gd`); scoring, timer, HUD, and results stay in #47. Owner: Brzana; #46/#47.
- Whether the host has a second control device; web host panel is post-MVP
  (D-26), so no action for the MFD.
