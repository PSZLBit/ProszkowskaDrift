# Product Requirements

Status: Decided
Last updated: 2026-12-21

Implementation status is summarized by area below. Per-item reconciliation is
tracked in [#67](https://github.com/PSZLBit/ProszkowskaDrift/issues/67); items
are planned unless the summary or the item says otherwise. Game rules and tuning
values are in `02-game-domain/game-design.md`; architecture and protocol are in
`06-development/architecture.md` and `06-development/protocol.md`. The platform
is described in
[ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md) and
[`hosted-platform-plan.md`](../06-development/hosted-platform-plan.md). The
requirements of the retired local system (Android tablet controller, Go server,
Godot game, offline operation) were replaced at the cutover (D-67).

## Implementation Status (2026-12-21)

| Area | Status | Evidence |
|---|---|---|
| Controller (phone) | Implemented: shell, layout renderer, reconnect, wake lock, fullscreen, vibration, custom module loading. Real-phone latency measurements are pending (H7). | `apps/controller`, D-60 |
| Room (Worker + Durable Object) | Implemented: rooms, tokens, slots, phases, kick, input validation, alarms, gamemaster sign-in. | `apps/worker`, `packages/room-core`, D-56 to D-59 |
| Host page | Implemented: sign-in gate, lobby, QR code, players, kick, round controls, fullscreen, resume. | `apps/host`, D-61 |
| Game | Implemented as the hosted module `games/proszkowska-drift`; art is placeholders only until assets are hosted. | D-63, assets issue |
| Post-MVP | Not implemented | D-26 |

The MFD subset is defined in `02-game-domain/game-design.md` ("MFD Baseline",
D-38). For the MFD, the baseline applies to `FR-G02`, `FR-G03`, `FR-G05`,
`FR-G06`, and `FR-G09`: 1–4 cars, a shared 180 s timer, one task per player with
four exclusive target spots, no auto-skip, direct start without a countdown, a
minimal display HUD, host-started results, and a disconnected car stopping while
its slot and task stay reserved. The MVP-only parts of those requirements — five
tasks and the 24-spot pool, auto-skip, finish bonus, ratings, controller
feedback, countdown, animated attract mode, all-disconnected pause, full
reset/kick flows, and crash recovery — remain MVP.

## Controller (`apps/controller`, phone browser)

- `FR-C01` Join and register: open `/j/<code>`, send a random player token from
  `localStorage`, and receive a player slot, color, label, and the game's
  controller definition.
- `FR-C02` Input send: while a round is active, send the control values on change
  at most 30 Hz with a sequence number and a 4 Hz keepalive. Stop sending on
  pause, round end, or disconnect.
- `FR-C03` Feedback: show connection state, player slot/color, current parking
  task, score, round time, and round state (`Ready`, `Countdown`, `Playing`,
  `Paused`, `Finished`, `Results`); vibrate on game feedback.
- `FR-C04` Reconnect: reconnect automatically with backoff, reclaim the same
  slot with the player token, and show a reconnect overlay. No page reload
  required.
- `FR-C05` Mobile browsers: run in current Android Chrome and iOS Safari;
  landscape or portrait as the layout asks; keep the screen awake; request
  fullscreen and orientation where the browser allows.
- `FR-C06` Controller only: do not render the game map or simulate car movement
  on the phone.
- `FR-C07` Game change: swap the pad when the host changes the game between
  rounds, without a reload.

## Room (`apps/worker`, `packages/room-core`)

- `FR-S01` Room creation: a signed-in gamemaster creates a room and receives a
  5-character code and a host token; the Worker serves the bundles and forwards
  WebSocket upgrades to the room's Durable Object.
- `FR-S02` Slots: assign one of up to `maxPlayers` slots and a color to each
  player token, reject duplicate active tokens, and let the host kick a slot.
- `FR-S03` Input validation and routing: verify the sender slot, the values
  against the game's input schema, rate, and sequence; drop invalid or stale
  input; forward valid input to the host. Never trust controller UI.
- `FR-S04` Disconnect and reconnect: detect dropped controllers from the socket
  close, reserve their slots, notify the host, and accept a reconnect with the
  same token.
- `FR-S05` Host commands: start, pause, resume, reset, end, and kick. Enforce
  every command in the room and reflect it on the screen and the phones.
- `FR-S06` Host resume: the host page resumes its room with the host token after a
  reload within a 60 s grace.
- `FR-S07` Room end: discard slots, tokens, connection handles, and state. Write
  no room or score data to D1.
- `FR-S08` Gamemaster accounts: invite-only sign-in with GitHub; only
  gamemasters create rooms or open host sockets; own-account deletion (D-54, D-58).
- `FR-S09` Limits: size, rate, and abuse limits per slot and per client IP
  (D-59).

## Game (`games/proszkowska-drift`, Phaser 3 + TypeScript in the host page)

- `FR-G01` Map and display: one fixed top-down map, whole map visible at once,
  fullscreen on the gamemaster's TV/monitor, 1920×1080 reference resolution.
- `FR-G02` Round: support 1–4 cars, a shared 180 s timer, countdown, playing,
  pause, results, and reset.
- `FR-G03` Parking tasks: assign five unique target spots per player, highlight
  the target in the player's color, and auto-skip a task after 45 s.
- `FR-G04` Movement and collisions: arcade car movement; collide with static
  environment only; disable car-to-car collisions; stop a car when input is
  missing for 500 ms.
- `FR-G05` Parking detection and scoring: detect a parked car from corner
  containment, speed, and a 0.3 s hold (D-42); compute time, precision, and collision
  scores as defined in `02-game-domain/game-design.md`.
- `FR-G06` HUD and results: show timer, scores, task status, collision count,
  winner, and a results screen for about 15 s.
- `FR-G07` Attract mode: show title, one-line instructions, start prompt, control
  hint, and optional anonymous event scores.
- `FR-G08` Controller feedback: send current task, score, time, and round state
  to the room for each player.
- `FR-G09` Pause and disconnect behavior: stop accepting input while paused;
  stop a disconnected car; show the reconnect/finished states.
- `FR-G10` Future-map hook: keep the perimeter loop in the map for a future
  racing mode, without implementing racing in MVP.

## Post-MVP (Not Implemented)

- `FR-P01` Racing mode on the perimeter loop.
- `FR-P02` Drift mechanic and skid effects.
- `FR-P03` Additional task types: delivery/pickup, parallel parking, obstacle
  courses, timed bonus spots.
- `FR-P04` A second operator device for the gamemaster.
- `FR-P05` Anonymous event leaderboard, only if it remains free of personal data.
- `FR-P06` Audio, richer art, and particle effects.

## Non-Functional Requirements

- `NFR-01` Room-authoritative session: slot assignment, kick, start/pause/reset/
  end, and input validity are enforced by the Worker and the room, not the
  controller.
- `NFR-02` Hosted on Cloudflare Workers + Durable Objects on the free plan
  (D-50); Workers Paid is the fallback. Internet access is required.
- `NFR-03` No player accounts, photos, or persistent personal data. Room state is
  discarded at room end; the only stored personal data is the gamemaster account
  in D1 (D-54). Only anonymous, transient event scores may be shown (D-25). An
  optional ephemeral player name is allowed in room state only (D-65).
- `NFR-04` Real-time targets: 60 FPS display, input at most 30 Hz, ≤100 ms
  input-to-visible response (D-23).
- `NFR-05` Phone compatibility: current Android Chrome and iOS Safari.
- `NFR-06` Robustness: auto-reconnect, clear recovery states, and a documented
  runbook.
- `NFR-07` English-only documentation, code, comments, commits, and UI strings
  (D-05).
- `NFR-08` Free-tier tooling only: GitHub, GitHub Actions within the free
  allowance, Cloudflare free plan, open-source libraries.
- `NFR-09` Event setup (laptop, display, internet, game) in under 15 minutes by
  one team member.
- `NFR-10` Readability: map, cars, targets, and scores must be legible from the
  intended spectator distance in the venue.

## Out of Scope for MVP

Native apps, player accounts/profiles, multiple simultaneous games in one room, multiple maps, map editor, 3D, realistic vehicle
physics, car-to-car collisions, racing, drift, and persistent leaderboards.
See `01-vision-scope/vision-scope.md`.
