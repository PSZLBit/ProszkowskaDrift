# Hosted Platform Plan

Status: Implemented
Last updated: 2026-12-21

This plan executes [ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md)
(D-49 to D-52, Decided 2026-12-15). The cutover (H8, D-67, 2026-12-21) removed
the local system; [`architecture.md`](architecture.md) and
[`protocol.md`](protocol.md) describe the implemented platform. The phase table
and the reuse map below are the record of how the platform was built.

## Target Runtime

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

- **Worker:** serves the static bundles, creates rooms, and forwards WebSocket
  upgrades to the room's Durable Object (`idFromName(code)`). Room creation
  picks a random 5-character code from an alphabet without ambiguous letters
  and retries on a collision. `locationHint: "eeur"` keeps the object near the
  team.
- **Room Durable Object:** accepts sockets with `ctx.acceptWebSocket(ws,
  [role])`. Per-connection state (role, slot, token hash) is stored with
  `serializeAttachment`; room state (slots, tokens, phase, game id) is stored in
  Durable Object storage because hibernation clears memory. `ping`/`pong` uses
  `setWebSocketAutoResponse`, so keepalives neither wake nor bill the object.
  `alarm()` runs the timers: host grace (60 s), empty-room expiry (5 min), idle
  expiry (2 h), and the all-disconnected pause (D-24). Room end calls
  `deleteAll()`.
- **Host app:** the gamemaster signs in first (invite-only account, D-54). It then
  creates the room, shows the QR code and the player list, kicks players, starts
  rounds, loads the selected game's screen module, and resumes its room with the
  host token after a page reload. Players never see the sign-in page; they join
  by QR code only.
- **Controller shell:** joins with a random player token from `localStorage`,
  reconnects with capped backoff, renders the game's layout or loads its custom
  module, sends input on change (at most 30 Hz) with a 4 Hz keepalive, keeps
  the screen awake, and requests fullscreen and orientation.

## Stack

| Layer | Choice |
|-------|--------|
| Backend | Cloudflare Workers + Durable Objects (TypeScript, `wrangler`), WebSocket Hibernation API |
| Front ends (host, controller, games) | TypeScript strict + Vite (D-43), root npm workspaces |
| Shell UI (host, controller) | Preact (small bundle for phones) |
| Games | Phaser 3.90.0 (pinned), `GameModule` interface |
| QR code | `qrcode-generator`, rendered in the host page |
| Tests | Vitest; `@cloudflare/vitest-plugin` (the renamed `@cloudflare/vitest-pool-workers`, D-57) for the Worker and the Durable Object; Playwright with one host and several mobile contexts on `wrangler dev` |
| Deploy | Cloudflare Workers Builds (Git integration) builds and deploys `main`; no Cloudflare token in GitHub; GitHub Actions keeps tests and docs; `*.workers.dev` domain (D-53) |
| Gamemaster accounts | Invite-only. Sign-in with GitHub (OAuth, D-58); single-use invitation links; accounts and invitations in Cloudflare D1; session cookie checked by the Worker for room creation and host connections (D-54, ADR-0006 amendment). Players have no accounts. |
| Transport | WebSocket + JSON, protocol version 2 (D-52), behind a `Transport` interface in the SDK so a WebRTC data channel can be added later if latency requires it (new decision needed) |

Versions are pinned in `tooling-plan.md` when each package is added (H1–H7).

## Trust Boundary

| Component | Owns |
|-----------|------|
| Worker | Gamemaster sign-in (GitHub OAuth callback, D-58), invitation redemption, logout, own-account deletion, session check, account and invitation storage in D1; only gamemasters can create rooms |
| Room Durable Object | Room code, host and player tokens, slot assignment, kick, phases, input validation against the manifest schema, rate and size limits |
| Host page | Simulation, collisions, task assignment, scoring, rendering, for its own room only |
| Controller | Nothing. Untrusted input source; never talks to the host directly |

## Free-Plan Budget

From the Cloudflare docs on 2026-12-15: 100,000 Durable Object requests per day;
incoming WebSocket messages count 20:1; outgoing messages are free; 13,000 GB-s
of duration per day; the quota resets at 00:00 UTC, and requests fail after it
is spent.

| Case | Estimate |
|------|----------|
| 4 players at a constant 25 Hz | 100 msg/s → 5 requests/s → ~18,000 requests/h → ~5.5 h/day |
| Duration at 128 MB while active | ~28 h/day |

Mitigations: send-on-change input, ping auto-response, change-only host
feedback. Usage is measured in H7. Fallback: Workers Paid ($5/month), no code
change.

## Repository Layout (at cutover)

```text
apps/worker               Worker + Room Durable Object (wrangler config)
apps/host                 gamemaster page
apps/controller           phone controller shell
games/proszkowska-drift   manifest.json, screen module, optional controller module
packages/protocol         protocol v2 types, validators, manifest schema
packages/room-core        pure room logic (port of the Go session/validation)
packages/sdk              host and controller SDKs, Transport abstraction
packages/theme            shared colour tokens, fonts, slot colours (D-66)
documentation/
```

Root `package.json` with npm workspaces. Vite builds every front end into one
output folder that the Worker serves as Static Assets, with hashed, immutable
file names. Each game's screen and controller module are separate chunks.

## Game and Controller Model (D-51)

`games/<id>/manifest.json`:

```json
{
  "id": "proszkowska-drift",
  "version": "1.0.0",
  "name": "Proszkowska Drift",
  "minPlayers": 1,
  "maxPlayers": 4,
  "controller": {
    "kind": "layout",
    "layout": {
      "orientation": "landscape",
      "controls": [
        { "id": "left", "type": "button", "zone": "left" },
        { "id": "right", "type": "button", "zone": "left" },
        { "id": "forward", "type": "button", "zone": "right" },
        { "id": "reverse", "type": "button", "zone": "right" }
      ]
    }
  }
}
```

The example layout is the interim D-14 scheme, not a final decision. Built-in
control types: `button`, `axis-x`, `joystick`, `dpad`, `slider`. A custom
controller uses `{"kind": "custom", "entry": "controller.ts", "inputSchema":
{...}}`; the schema lets the room validate its input.

Interfaces (in `packages/sdk`):

- `GameModule { mount(el, hostSdk), unmount() }` for the screen. `HostSdk`
  gives the room code, the manifest, the players, the room phase (D-63),
  `reportPhase`, `toPlayer`, `broadcast`, and room events, including
  `room_state` after the host page reconnects, so a game can send again what
  the gap dropped (D-63).
- `ControllerModule { mount(el, controllerSdk), unmount() }` for a custom pad.

Join flow:

1. The host picks a game, calls `POST /api/rooms`, gets `{code, hostToken}`,
   opens `/ws/host/<code>`, shows the QR code for `/j/<code>`, and imports the
   game's screen module.
2. The phone opens `/j/<code>`, connects to `/ws/play/<code>`, sends `join`, and
   receives `welcome` with its slot, color, and the game's controller definition.
3. The shell renders the layout or imports the custom controller chunk.
4. A game change between rounds sends `game_changed`; the shell swaps the pad
   without a page reload.

## Reuse Map (Record)

| Local system (removed in D-67) | Hosted platform |
|--------------------------------|-----------------|
| `server/internal/session/session.go` and its tests | Ported to `packages/room-core` (H2, D-56) as the `Room` reducer; `maxPlayers` from the manifest; hashed player token instead of device token; `tick()` runs from `alarm()` with `nextDeadline()`; the controller idle timeout is dropped |
| `server/internal/validation/validation.go` | `Sequence` and `RateLimiter` ported to `packages/room-core`; `ValidInput` became schema validation in `packages/protocol` |
| `server/internal/gameserver`, `protocol`, `supervisor`, `cmd/*` | Replaced by the Worker and Room Durable Object |
| `game/src/{sim,parking,scoring,round,tasks,map,geometry,ui,render,input}` | Moved to `games/proszkowska-drift/` with their tests (H6, D-63) |
| `game/src/main.ts`, `game/src/net/serverConnection.ts`, `game/src/protocol/protocol.ts` | Replaced by `packages/sdk`, `packages/protocol`, and the screen module `games/proszkowska-drift/src/screen.ts` (H6, D-63) |
| Godot files in `game/`, `controller-android/`, Go/Godot/Android CI jobs | Removed at the cutover (H8, D-67) |

## Phases

Each phase is its own issue and pull request.

| Phase | Content | Exit |
|-------|---------|------|
| H0 | ADR-0006, decision log D-49–D-52, this plan, protocol v2 draft, AGENTS.md, router, glossary | Docs merged; `mkdocs build --strict` passes |
| H1 | Root npm workspaces, shared tsconfig, `packages/protocol` (v2 types, validators, manifest schema), test-first | Type check and unit tests pass in CI |
| H2 | `packages/room-core`: port of session and validation logic, test-first | Ported Go test cases pass |
| H3 | Two pull requests (D-57). PR 1: `apps/worker` Worker, Room Durable Object, hibernation, alarms, room creation and rate limits, Static Assets, D1 schema and session check. PR 2 (D-58): GitHub sign-in, invitation redemption, admin scripts for issuing invitations and deleting accounts, self-service account deletion (D-54) | `@cloudflare/vitest-plugin` tests pass; room creation and host sockets without a valid session are refused (PR 1); sign-in and invitations work (PR 2) |
| H4 | `apps/controller`: shell, token, reconnect, layout renderer (multi-touch), send-on-change, wake lock, fullscreen, vibration, custom-module loading; `packages/sdk` with the controller connection and input scheduler; `/j/<code>` served by the Worker; dev host script (D-60) | Unit tests and a manual phone check (M-H4-PHONES) |
| H5 | `apps/host`: sign-in gate, lobby, QR, player list, kick, start, fullscreen, game import, host resume; `HostConnection` and `HostSdk` in `packages/sdk`; manifest `screen` field and a built-in test screen until H6 (D-61) | Playwright test with one signed-in host and two phone contexts; a signed-out visit to the host page shows only sign-in |
| H6 | Proszkowska Drift as a `GameModule` with the interim layout and per-player feedback; the local Phaser client is removed (D-63) | Existing game tests pass; a full round in the e2e test |
| H7 | Pre-deploy review of H1–H6 (D-64); Workers Builds deploys `main` (settings in D-64, preview builds off; CI required before merge); measurements on real phones | Latency p50/p95 and requests per hour recorded in `testing.md` |
| H8 | Cutover (D-67, issue #110): remove `server/`, the Godot files, `controller-android/`, and the old CI jobs; rewrite the affected docs. The second small game with a custom controller was split off (D-51) and is Super Bash Folds (D-68, #109) | Old stack removed; docs describe the new runtime as implemented |

Order: H0 → H1 → H2 → H3, with H4 and H5 in parallel after H1 → H6 → H7 → H8.

## Checks

- Unit tests (Vitest) for protocol, manifests, room-core, and game logic.
- Durable Object tests with `@cloudflare/vitest-plugin`: room create and
  resume, state after hibernation, alarm timers, kick, all-disconnected pause,
  limits.
- Worker tests for D-54: room creation and host WebSocket upgrade refused
  without a session; an invitation works once and expires; an account can be
  deleted and its D1 row is gone; no room or score data is written to D1.
- Playwright on `wrangler dev`: one host context and two mobile contexts —
  create room, join, input moves a car, kick, reconnect, game change swaps the
  pad.
- Manual on `*.workers.dev`: four real phones (Android Chrome and iOS Safari),
  input-to-visible ≤100 ms (D-23), 60 FPS on the host laptop, request count in
  the Cloudflare dashboard after one hour of play.

## Documentation Updated at Cutover

Done in D-67: `architecture.md`, `protocol.md` (now version 2), `roles-sessions.md`,
`vision-scope.md`, `requirements.md`, `festival-operations.md`,
`hardware-inventory.md`, `testing.md`, `tooling-plan.md`, `workflow.md`,
`roadmap.md`, root `README.md`, and AGENTS.md. ADR-0001, ADR-0002, ADR-0003,
and ADR-0005 are marked Superseded.
