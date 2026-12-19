# Decision Log

Status: Decided
Last updated: 2026-12-19

Register of all team decisions. Newest entries on top.
For larger decisions, create an ADR file in this folder using `_templates/adr.md`
and link it here. The ADR threshold is defined in
[`documentation-rules.md`](../00-meta/documentation-rules.md#adr-threshold).

| Date       | ID   | Decision                                                                                                                                  | Status  | Owner |
| ---------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----- |
| 2026-12-19 | D-54 | Decided: gamemaster accounts are invite-only and required to host in the hosted platform. Players never create accounts; they join by QR code and a random player token (D-49). A gamemaster signs in with Google or GitHub (OAuth; only the provider user ID and e-mail address are requested) and can create rooms only after redeeming a single-use, expiring invitation link issued by an administrator. Accounts are stored in Cloudflare D1, the only new storage component, which holds accounts and invitations only; room state stays in Durable Objects (D-50). Stored personal data is limited to the provider user ID, e-mail address, invitation and login dates; no names, photos, or other profile data; deletion of an account on request. This amends D-12 and D-25 for the gamemaster role only. AGENTS.md's stack rule is amended to allow D1 and the two OAuth providers for this purpose. The invitation issuing process and the OAuth app owner are open (see Open Items). See [ADR-0006](adr-0006-hosted-web-platform.md), amendment 2026-12-19. | Decided | Brzana |
| 2026-12-19 | D-53 | Decided: the hosted platform is deployed by Cloudflare Workers Builds, the Git integration connected to this repository, which builds and deploys `main`. This replaces the `wrangler deploy` step in GitHub Actions from D-50; no Cloudflare API token or account ID is stored in GitHub. GitHub Actions keeps tests, builds, and the documentation site. Workers Builds does not wait for GitHub Actions, so a green CI run must be required before merging to `main`. The build settings are configured when `apps/worker` exists (H3, H7). | Decided | Brzana |
| 2026-12-15 | D-52 | Decided: the hosted platform uses protocol version 2: WebSocket + JSON with the same envelope and `v: 2`; rooms with 5-character codes, host resume with a host token, schema-based controller input (`axes`, `buttons`) sent on change with a keepalive, pass-through game messages (`to_player`, `broadcast`, `custom`), and new error codes. Draft contract in [`protocol-v2.md`](../06-development/protocol-v2.md); finalized with tests in H1. Version 1 stays the implemented contract until cutover (H8). See [ADR-0006](adr-0006-hosted-web-platform.md). | Decided | Brzana |
| 2026-12-15 | D-51 | Decided: each game is a package under `games/<id>/` with a `manifest.json` (id, version, name, player range, controller definition), a screen module (`GameModule`), and an optional controller module (`ControllerModule`). The controller definition is a declarative `layout` (built-in `button`, `axis-x`, `joystick`, `dpad`, `slider`) rendered by a generic phone shell, or a `custom` module loaded with `import()` that still declares an input schema for server-side validation. Game and controller code comes only from this repository. See [ADR-0006](adr-0006-hosted-web-platform.md). | Decided | Brzana |
| 2026-12-15 | D-50 | Decided: the backend runs on Cloudflare Workers + Durable Objects on the free plan, written in TypeScript: one `Room` Durable Object per room with the WebSocket Hibernation API, alarms for timers, and Durable Object storage for the small room state; the Worker serves all front-end bundles as Static Assets; deploy with `wrangler deploy` from GitHub Actions to `*.workers.dev` (deploy path changed by D-53). The Go server is ported to TypeScript and removed at cutover. Free quota (100k requests/day, incoming WebSocket messages 20:1) is about 5.5 h/day of four-player play at 25 Hz; send-on-change input reduces it; Workers Paid ($5/month) is the fallback. Supersedes the Go server in D-22 and the supervisor in D-37 at cutover. See [ADR-0006](adr-0006-hosted-web-platform.md). | Decided | Brzana |
| 2026-12-15 | D-49 | Decided: the product becomes a hosted multi-game party platform. A gamemaster opens the host page in a browser; the page is the game screen (TV/monitor) and shows a QR code; players join with their own phones and get a web controller chosen for the selected game. The game simulates and scores in the host page; the backend owns rooms, tokens, slots, phases, kick, and input validation. Hosted-only, no offline/LAN mode. The Android 4.4 tablets and `controller-android/` are retired. At cutover (H8) this supersedes D-07 (layout), D-08 and D-20 (Android controller), D-10 (one tablet per player), D-21 (fixed tablets), the laptop process model in D-22, and D-26's "web host panel is Post-MVP". D-12, D-14 (TBD), D-23, D-24 (reconnect rules), D-25, and D-43 to D-46 stay. Plan: [`hosted-platform-plan.md`](../06-development/hosted-platform-plan.md); [ADR-0006](adr-0006-hosted-web-platform.md). | Decided | Brzana |
| 2026-12-15 | D-48 | Decided: the Phaser client renders the MFD map and cars with the "Large Parking Lot" sheets B-01, B-03, and B-05 (D-34, D-39). Vite `import.meta.glob` picks each purchased sheet from `game/assets/Large Parking Lot/` when it is installed and the committed placeholder otherwise, so CI and fresh clones build unchanged; frames are defined on the shared 48 px grid in `game/src/render/artSheets.ts`. Ground is asphalt tiles (ring road tinted darker), cars are top-down pickups in the slot colors (red, blue, green, yellow), planters are concrete beds with bushes, bumps are rubber bump sprites, and wear decals are added. Bay lines, lane lines, and kerbs are painted on the authoritative rects from `mfdMap.ts` instead of 2×3 bay tiles, so the art matches detection exactly. The Godot-only car sheet `2D_TOPDOWN_PIXELART_CARS.png` (provenance pending, #35) is not used. A local `dist/` built with the purchased pack must not be published or shared. Supersedes the "art swap not ported yet" note in D-45. | Decided | Brzana |
| 2026-12-09 | D-46 | Decided: the Phaser client draws the round HUD (timer, state line, scoreboard, results panel, notices) as Phaser text objects inside the scene, not as a DOM overlay. The text rules (MM:SS, row and result formats) are pure functions and unit-tested. Round orchestration is a pure controller (`RoundController`) that owns the clock, scores, and task manager and reports through an injected `send`. The F12 serverless debug round is kept as in Godot (refused while connected). Q-to-quit is not ported: the page runs fullscreen on the laptop and the browser or kiosk shell owns exit. Host shell choice remains open. | Decided | Brzana |
| 2026-12-09 | D-45 | Decided: the Phaser client uses a custom arcade car model in TypeScript, with no physics library. The car is an oriented rectangle (73.75×32.5 px, as in Godot) tested against the static rectangles (walls and two planters) with the separating axis theorem; a blocked move slides per axis, and a contact halves the speed as in `car.gd`. Phaser 3.90.0 (pinned) is used for rendering and input only. Arcade Physics has no rotated bodies, and Matter.js would add a dependency with no gain for this model. Speed bumps (D-41) are trigger rectangles, not solids. Rendering uses primitives for the map and cars; the purchased art swap (D-35) is not ported yet. Host shell remains open. | Decided | Brzana |
| 2026-12-09 | D-44 | Decided: the Phaser spike planned in ADR-0005 (P1, D-18) is waived. MVP implementation of the Phaser client starts directly in phase P2 (scaffold). The spike measurements move to the existing gates: the P7 parity gate (scripted replay against the Godot client) before cutover, and the target-laptop checks for 60 FPS, ≤100 ms input-to-visible, handling, and kiosk behavior (D-23, `testing.md`) before the MVP demo. Godot stays the implemented client until cutover. Car physics approach and host shell are decided during P2/P5 implementation and recorded here. AGENTS.md updated accordingly. | Decided | Brzana |
| 2026-12-09 | D-43 | Decided by the team: the game client (`game/`) moves from Godot 4 (GDScript) to Phaser 3 + TypeScript (strict), built with Vite, tested with Vitest and Playwright, and run as a fullscreen browser page on the laptop. The Go server, the WebSocket + JSON protocol, the Kotlin controller, session rules, and server authority are unchanged. Godot stays the implemented and working client until the migration cutover (P8). The spike gate (four cars at 60 FPS, ≤100 ms input-to-visible, handling parity, kiosk behavior on the target laptop) is waived by D-44; the parity gate (P7) still gates the cutover. If a gate fails, the team records a new dated entry. Host shell, bundle serving, tooling pins, and map authoring remain open items (physics approach: D-45). Supersedes the Godot choice in D-22 at cutover. See [ADR-0005](adr-0005-phaser-game-client.md) and [`phaser-migration-plan.md`](../06-development/phaser-migration-plan.md). | Decided | Brzana |
| 2026-11-25 | D-42 | Parking detection is softened after the 2026-11-25 playtest: the hold drops from 0.5 s to 0.3 s, the speed gate rises from 40 px/s to 60 px/s, and corners are tested against the spot grown by 8 px per side. The 73.75 px car in a 96 px spot left only ~11 px lateral margin, so visually-parked cars failed to complete on coarse tablet controls. Scoring and spot geometry are unchanged. | Decided | Team  |
| 2026-11-25 | D-41 | Speed bumps are an MFD mechanic on the ring road; D-38 bay, spawn, and planter positions are unchanged. Six 96×96 data-driven strips (`mfd_map.gd`, three per side road) slow a fast entry (over 150 px/s) to 80 px/s, kick the heading ±12° to a random side, and count one hit through the shared collision penalty (−10, cap −30); slow crossings are free. Strips are painted with the B-01 hazard-stripe tile by `mfd_tilemap.gd`. Requested with a photo of the real lot (central parking, road around); the fixed single-map rule (D-19) still holds. | Decided | Team  |
| 2026-11-19 | D-40 | The MFD visual map is committed as `game/scenes/map/mfd_tilemap.tscn` + `game/scripts/mfd_tilemap.gd`: it paints the 40×22 `proszkowska-mfd-1` layout (kerb, ring road, lot, grass islands, four 2×3 bays) from the generated placeholder TileSet at runtime, with markers matching `mfd_map.gd`. No TileSet or baked tile data is committed (D-34, D-39); detection stays authoritative and target beacons highlight spots. A 16px-grid `game/tile_map.tscn` draft referencing the local-only TileSet was not committed. | Decided | Team  |
| 2026-11-10 | D-39 | The game keeps committed placeholder atlases for the purchased parking-lot tileset (brought in via the #47 branch; renumbered from D-35 to resolve a collision with the merged controller-scaffold D-35). Placeholders match the purchased sheets' pixel dimensions and 48×48 grid, and `ParkingLotTilesetBuilder` generates the TileSet on demand: `game/tilesets/parking_lot.tres` (gitignored) from the placeholders, plus `parking_lot.local.tres` (gitignored) from the purchased sheets when they are installed. The map and tests regenerate the committed-path TileSet when it is missing, and CI runs the generator before tests. No TileSet is committed (D-34). | Decided | Team  |
| 2026-11-10 | D-38 | The Minimum Festival Demo gameplay baseline is Decided: the fixed map `proszkowska-mfd-1` has four 96×144 parking bays (`A-01`–`A-04`) and four spawns; one task per player is assigned exclusively in rotating spot order; a task completes with all four car corners inside the spot, speed ≤40 px/s, and a 0.5 s hold; the 180 s round ends early when all connected players finish; scoring is time 100→10 over 30 s plus center/angle precision 0–40 and −10 per collision (max −30), with no MFD finish bonus; the MFD shows a minimal display HUD and host-started results. Five tasks, auto-skip, finish bonus, controller feedback, countdown, pause/reset, and the 24-spot map remain MVP; D-19 is unchanged ([game design](../02-game-domain/game-design.md), [ADR-0004](adr-0004-host-command-roundid.md)). | Decided | Team  |
| 2026-11-10 | D-37 | Game process supervision for the MVP is implemented as an optional in-process Go supervisor (`server/internal/supervisor`, enabled with `--game-binary`): it starts Godot with a per-launch token and restarts it after unexpected exits, returning the session to `Attract`. Server restart and the festival launcher/wrapper remain future work. The shell-script launcher option is not used. | Decided | Team  |
| 2026-11-10 | D-36 | ADRs are required when a decision selects or changes the stack, transport, an architecture boundary, a cross-component contract, or a build/runtime interface constraint. Product tuning, performance targets, privacy rules, delivery plans, and process agreements are recorded in their module documents and dated decision-log rows without an ADR. ADR links in decision rows, the ADR index, the decision map, and the open TBD/validation register stay current. | Decided | Team |
| 2026-11-09 | D-35 | The S0-05 controller WebSocket spike is promoted to the production `controller-android/` scaffold after cleanup, following the D-32 precedent. The scaffold uses OkHttp 3.12.x, a device-token `hello`, 25 Hz phase-gated input, ping/pong liveness with a bounded watchdog, malformed-frame tolerance, and reconnect with capped backoff; duplicate-token `token_in_use` is retryable while invalid-token `auth_failed` stays fatal. Real-tablet install, latency, and stability evidence remains tracked in issues #11 and #48 until recorded. D-18 continues to apply to throwaway prototype logic, not this scaffold. | Decided | Team  |
| 2026-11-04 | D-34 | Purchased third-party art assets are kept out of the public Git repository. The "Large Parking Lot" tileset is ignored by `.gitignore`; each team member installs the purchased copy locally, and provenance stays recorded in `game/assets/CREDITS.md`. The ignore rule applies to new commits; existing commits are not rewritten for the MVP. | Decided | Team  |
| 2026-11-03 | D-33 | Sprint 1 (2026-10-26 – 2026-11-01) did not meet its M1 first-half goal; only the game scaffold landed. Sprint 2 is re-baselined to a single-tablet end-to-end vertical slice, and four-player validation moves to Sprint 3 as the M2/MFD acceptance run. The M1 exit is one complete round with one task type on one real tablet. The MFD (2026-11-15) and festival-ready (2026-11-18) dates do not change; the full MVP remains a stretch. Non-MFD work moves to Sprint 3/4 or Post-MVP. | Decided | Team |
| 2026-10-26 | D-32 | The S0-05 Godot integration is promoted to the production `game/` scaffold after cleanup. The scaffold keeps one `/ws/game` connection, maps slots 1–4 to four cars with a slot-keyed input store, and validates protocol/config before play. Four-car/TV/FPS evidence remains tracked in issue #13 until the hardware check is recorded. D-18 continues to apply to throwaway prototype logic, not this scaffold. | Decided | Team  |
| 2026-10-21 | D-31 | The festival date is 2026-11-24, confirmed with the organizers. The internal festival-ready target is 2026-11-18, with 2026-11-19–23 reserved for fixes, setup, and final rehearsal. The Minimum Festival Demo (MFD) is the committed scope and the full MVP is a stretch goal on a five-sprint calendar ([roadmap](../06-development/roadmap.md)). | Decided | Team  |
| 2026-10-20 | D-30 | Project documentation is published as a read-only MkDocs site on GitHub Pages through GitHub Actions (deployment enabled 2026-11-09; see [Status Notes](#status-notes)); `documentation/` remains the source of truth and the in-repo router stays authoritative. MkDocs is pinned in `requirements-docs.txt` and CI runs `mkdocs build --strict`. | Decided | Team  |
| 2026-10-19 | D-29 | On a task branch, commit each coherent step without waiting for a separate instruction; pushing, merging, and opening pull requests still require an explicit request. | Decided | Team  |
| 2026-10-19 | D-28 | Engineering working agreement: English-only artifacts; small, regular commits using feat/fix/docs/test/chore/spike prefixes; test-first for pure logic; tests or documented manual hardware checks for every behavior change; no direct pushes to main and no history rewrites. | Decided | Team  |
| 2026-10-19 | D-27 | Delivery uses one-week sprints, a weekly demo and retrospective, GitHub Projects issues/milestones, documented DoR/DoD, peer review, CI, and explicit AI-assistance disclosure. | Decided | Team  |
| 2026-10-19 | D-26 | Delivery is split into Minimum Festival Demo, MVP, and Post-MVP; racing, drift, extra task types, and a web host panel are Post-MVP. | Decided | Team  |
| 2026-10-19 | D-25 | The MVP stores session state in memory only, with no accounts, player names, persistent profiles, or personal data; only anonymous in-memory event scores may be shown. | Decided | Team  |
| 2026-10-19 | D-24 | A disconnected controller's car stops and its slot is reserved for automatic reclaim; all-disconnected pauses the round, late join is between rounds, and game/server crashes restart to Attract with the current round lost ([ADR-0003](adr-0003-session-lifecycle-and-recovery.md)). | Decided | Team  |
| 2026-10-19 | D-23 | Real-time targets are 60 FPS display, 20–30 Hz controller input, and at most 100 ms input-to-visible-response latency, to be measured in Sprint 0. | Decided | Team  |
| 2026-10-19 | D-22 | The MVP stack is Go for the server, Godot 4 for the game/display, and minimal Kotlin for the controller, connected by WebSocket + JSON; the server owns session/input authority and the game owns simulation/scoring, with in-memory state ([ADR-0001](adr-0001-mvp-architecture.md)). The Godot part is superseded by D-43 at cutover (P8); until then Godot is the implemented client. | Decided | Team  |
| 2026-10-19 | D-21 | The four fixed tablets connect automatically to a configured server address, register a random device token, and reclaim their slot after reconnect; QR or manual address entry is only a setup fallback ([ADR-0003](adr-0003-session-lifecycle-and-recovery.md)). | Decided | Team  |
| 2026-10-19 | D-20 | The controller targets Android 4.4.2 (API 19) with a minimal Kotlin app: plain Views, no Compose, no OkHttp 4, and no AndroidX unless a library is proven API 19 compatible; compatibility is validated in Sprint 0, with a minimal Java app as the documented fallback ([ADR-0002](adr-0002-legacy-android-controller.md)). | Decided | Team  |
| 2026-10-19 | D-19 | The MVP is a top-down 2D parking time attack: 1–4 independent players, one fixed map, 3-minute rounds, five parking tasks per player, environment collisions only, and scoring for time, precision, and collisions ([game design](../02-game-domain/game-design.md)). | Decided | Team  |
| 2026-10-19 | D-18 | Timeboxed spikes of up to one week are allowed to resolve TBD items; spike code is throwaway, not merged as production, and results are recorded in the decision log. | Decided | Team  |
| 2026-10-16 | D-17 | Server language, game engine, and controller-to-server transport protocol are not selected yet. Do not introduce them without a decision. | Superseded by D-22 | Team  |
| 2026-10-16 | D-16 | Latency target and update/tick rate are TBD. Do not invent numbers in code or docs.                                                       | Superseded by D-23 | Team  |
| 2026-10-16 | D-15 | Disconnect, rejoin, late join, and host-crash handling are TBD.                                                                           | Superseded by D-24 | Team  |
| 2026-10-16 | D-14 | Controller input set and per-controller feedback are TBD.                                                                                 | TBD     | TracerDS |
| 2026-10-16 | D-13 | Game concept, rules, and win condition are TBD. Do not implement game logic until `02-game-domain/domain-overview.md` reaches `Decided`.  | Superseded by D-19 | Team  |
| 2026-10-16 | D-12 | No accounts and no retained personal data. Old account/role/18+/GDPR-DOB model is archived. Sessions hold transient state only.           | Decided | Team  |
| 2026-10-16 | D-11 | Server and game are separate so the game can be swapped via a stable game interface ([ADR-0001](adr-0001-mvp-architecture.md)).                                                      | Decided | Team  |
| 2026-10-16 | D-10 | One session hosts 1–4 players, one Android tablet per player.                                                                             | Decided | Team  |
| 2026-10-16 | D-09 | Local-network only (e.g. shared WiFi). Tablets join via lobby code/QR. No internet play for MVP.                                          | Superseded by D-21 | Team  |
| 2026-10-16 | D-08 | Controller app is Android-only, Kotlin native, in `controller-android/` ([ADR-0002](adr-0002-legacy-android-controller.md)).                                                                  | Decided | Team  |
| 2026-10-16 | D-07 | Monorepo layout: `server/`, `game/`, `controller-android/`, `documentation/`.                                                             | Decided | Team  |
| 2026-10-16 | D-06 | Pivot from the Flanki tournament-management web app to the local real-time play system (controllers + server + swappable game + big-screen display). Old Flanki docs were removed from the working tree; decision history is retained. D-03 is superseded. | Decided | Team  |
| 2026-10-13 | D-05 | All project artifacts (docs, code, comments, commits) are in English.                                                                     | Decided | Team  |
| 2026-10-13 | D-04 | `documentation/` is the source of truth; agents use read-first / update-after protocol.                                                   | Decided | Team  |
| 2026-10-13 | D-03 | MVP bracket format is single-elimination only.                                                                                            | Superseded by D-06 | Team  |
| 2026-10-13 | D-02 | Date of birth is private; never exposed in public views, APIs, or logs.                                                                   | Superseded by D-12 | Team  |
| 2026-10-13 | D-01 | Tech stack, database, and hosting are not selected yet. Do not introduce them without a decision.                                         | Superseded by D-22 and D-25 | Team  |

## Spike Results

| Date | Spike | Result | Evidence |
|------|-------|--------|----------|
| 2026-11-10 | D-14 interim input check on T2 (#18) | Partial: single-tablet check of the spike 2+2 split buttons (LEFT/RIGHT left, FORWARD/REVERSE right) plus status/server/task header; input, connect, reconnect, and readability verified. No multi-tablet, comparison, timing, collision, or accessibility data. D-14 stays `TBD`; full T1–T4 four-person playtest still required. | `game-design.md`, "Controller Input Scheme (Open, D-14)" / "Interim Check 2026-11-10"; `controller-android/.../InputPadView.kt` on `feat/controller-scaffold` |
| 2026-11-09 | Controller WebSocket spike (`controller-android/`) | Pass for the host-JVM scope: endpoint/hello, 25 Hz phase-gated input, ping/pong watchdog, reconnect and duplicate-token retry, `game_unavailable` staying connected, sequence reset, stop/start, and fatal error handling are covered by fake-server tests plus debug build and lint. Real-tablet install, venue Wi-Fi, and latency evidence are pending (#11, #48). | [PR #63](https://github.com/PSZLBit/ProszkowskaDrift/pull/63), [`testing.md`](../06-development/testing.md), "Android Controller Build Checks" |
| 2026-10-26 | Godot four-car game scaffold | Partial: four-car slot mapping, protocol/config validation, token/fatal-error handling, reconnect backoff, and headless tests implemented. Target laptop/TV run and FPS/tearing notes still pending (#13). | [`testing.md`](../06-development/testing.md), "Game scaffold input path"; `game/tests/run_tests.gd` |
| 2026-10-22 | Godot `ServerInput` single-car WebSocket path | Pass for the tested path: handshake, heartbeat, auto-start, forwarded input, input-timeout path, and wired-car movement. Exact timeout boundary and established-connection reconnect were not exercised. | [PR #31](https://github.com/PSZLBit/ProszkowskaDrift/pull/31), single-car spike record |

## Open TBD and Validation Items

Open items are listed with a named owner, the next step, and the tracking issue.
The list does not change a decision; it records what is still unproven or
undecided. Hardware checks stay pending until they are run on the real devices.

| Open item | Owner | Next step | Tracking |
|---|---|---|---|
| Controller input scheme and feedback (D-14) | TracerDS | Playtest input options on T1–T4 (#18); implement feedback in #48; record the chosen scheme here | #18, #48 |
| MFD map, task skip, parking tolerance, and tuning | Brzana | MFD baseline landed as D-38; implement #46/#47; full GDD remains #32 | #46, #47, #32 |
| Finished-car rendering (hidden, ghosted, or finish area) | Brzana | Rendering is out of the MFD baseline (D-38); decide with the game slice in #47 | #47 |
| Target-finding UI (minimap vs on-map beacons) | Brzana | On-map beacons are the MFD baseline (D-38); implement in #47 | #47 |
| WebSocket libraries | TracerDS + GreenDude5 | Confirm Go `coder/websocket` v1.8.15 and OkHttp 3.12.x on API 19 in the architecture; production in #48 | #11, #48 |
| Supervisor and festival laptop OS | GreenDude5 + ZofiaDan | Game-only supervision implemented in PR #59 (merged, D-37); manual crash drill still pending (#15). Server restart and festival launcher remain #50. Decide Windows vs Linux in #49/#50 | #15, #49, #50 |
| Router model and static-IP plan | ZofiaDan | Choose the model and address plan during #49; document it in #50 | #49, #50 |
| Hardware checks and spares | ZofiaDan | S0-02 short Wi-Fi/charging check passed 2026-11-10 (#10); run the 30-minute Wi-Fi, reconnect, latency, touch/readability, and spare checks in #14/#49; update the inventory and ADR-0002 | #14, #49 |
| Gamepad fallback input (last resort) | ZofiaDan | Xbox 360/PC gamepad is the identified last-resort option only; do not implement without a decision, because the server accepts controller WebSocket connections only | #49 |
| Latency measurement (D-23) | ZofiaDan | Measure p50/p95 in #14 and record the evidence in `testing.md` | #14 |
| Protocol task/score messages | GreenDude5 + Brzana | Implement with #46/#47; update protocol coverage and tests | #46, #47 |
| Game client host shell: kiosk browser or Electron (D-43, D-44) | Brzana | Resolved by D-49: the host page runs in the gamemaster's own browser; no kiosk or Electron shell. Fullscreen behavior is checked in H5 | D-49 |
| Serving the game bundle: Go static handler or separate server; supervisor impact (D-43, D-37) | Brzana | Resolved by D-50: the Worker serves all bundles as Static Assets; the supervisor (D-37) is retired at cutover | D-50 |
| Car physics approach for the Phaser client (D-43, D-44) | Brzana | Decided by D-45 (custom arcade model); handling parity still to be checked by playtest in P7 | D-45 |
| Frontend toolchain pins: Node LTS, TypeScript, Vite, Vitest, Playwright (D-43) | Brzana (open; D-43 Decided) | Pin in P2 when the scaffold starts; record in `tooling-plan.md` | to create |
| Map authoring tool: Tiled JSON or code-only maps (D-43) | Brzana (open; D-43 Decided) | Decide in P5 | to create |
| Cloudflare account owner (D-50, D-53) | Brzana | Record who owns the account; configure Workers Builds when `apps/worker` exists | account created, repository connected |
| Free-plan quota and latency over the internet (D-50, D-23) | Brzana | Measure requests per hour and input-to-visible p50/p95 on real phones in H7; record in `testing.md`; decide on Workers Paid or WebRTC only with a new entry | to create |
| Second example game with a custom controller (D-51) | Brzana | Propose the game and record a decision before H8 | to create |
| Gamemaster accounts: OAuth app owner (Google, GitHub) and invitation issuing process (D-54) | Brzana | Decide who creates the Google and GitHub OAuth apps and how an administrator issues invitation links; record in ADR-0006 before H3 | to create |
| Delivery date after the 2026-11-24 festival entry (D-31) | Brzana (proposed; confirm) | Confirm the next delivery target before scheduling P2–P8 | to create |

The second host control device is Post-MVP (D-26) and is not an open item.

## ADR Index

| ADR | Decisions | Scope |
|---|---|---|
| [ADR-0001](adr-0001-mvp-architecture.md) | D-11, D-22 | Stack, transport, and server/game boundary |
| [ADR-0002](adr-0002-legacy-android-controller.md) | D-08, D-20 | Android 4.4.2 / API 19 controller |
| [ADR-0003](adr-0003-session-lifecycle-and-recovery.md) | D-21, D-24 | Session lifecycle, reconnect, and recovery |
| [ADR-0004](adr-0004-host-command-roundid.md) | D-38 | Server round identifier in `host_command start` |
| [ADR-0005](adr-0005-phaser-game-client.md) | D-43, D-44 | Game client moves to Phaser 3 + TypeScript |
| [ADR-0006](adr-0006-hosted-web-platform.md) | D-49, D-50, D-51, D-52, D-53, D-54 | Hosted web platform, Cloudflare backend, game/controller model, protocol v2, invite-only gamemaster accounts |

## Decision Map

This map links active decisions to their authoritative artifact. Superseded
decisions D-01, D-02, D-03, D-09, D-13, D-15, D-16, and D-17 remain in the
table above for history and have no active artifact.

| Artifact | Decisions |
|---|---|
| `documentation/README.md`, `00-meta/` | D-04, D-05, D-07, D-36 |
| [Decision log](decision-log.md) | D-06 |
| [Vision and scope](../01-vision-scope/vision-scope.md) | D-26 |
| [Game design](../02-game-domain/game-design.md) | D-14 (TBD), D-19, D-38 |
| [Players, sessions, and permissions](../03-players-sessions/roles-sessions.md) | D-10, D-12, D-21, D-24, D-25 |
| [Product requirements](../04-product/requirements.md) | D-19, D-26, D-38 |
| [ADR-0001](adr-0001-mvp-architecture.md) | D-11, D-22 |
| [ADR-0002](adr-0002-legacy-android-controller.md) | D-08, D-20 |
| [ADR-0003](adr-0003-session-lifecycle-and-recovery.md) | D-21, D-24 |
| [ADR-0004](adr-0004-host-command-roundid.md) | D-38 |
| [ADR-0006](adr-0006-hosted-web-platform.md), [Hosted platform plan](../06-development/hosted-platform-plan.md) | D-49, D-50, D-51, D-54 |
| [Protocol v2 draft](../06-development/protocol-v2.md) | D-52 |
| [Runtime architecture](../06-development/architecture.md) | D-11, D-21, D-22, D-23, D-24, D-32, D-37, D-40 |
| [Protocol](../06-development/protocol.md) | D-21, D-23, D-24, D-32, D-38 |
| [Testing strategy](../06-development/testing.md) | D-23, D-24, D-32 |
| [Roadmap](../06-development/roadmap.md) | D-26, D-31, D-33 |
| [Workflow](../06-development/workflow.md) | D-18, D-27, D-28, D-29, D-30 |
| [Sprint reviews](../06-development/sprint-reviews.md) | D-27, D-31, D-33 |
| `.gitignore`, `game/assets/CREDITS.md` | D-34, D-39 |

## Status Notes

| Date | Related | Note |
|---|---|---|
| 2026-11-10 | D-38 | The MFD gameplay baseline landed; the MFD Baseline section of `game-design.md` is Decided and is the implementation source for #46/#47. The rest of the document stays Draft for the full GDD (#32). |
| 2026-11-09 | D-14 | Owner set to TracerDS; the input scheme remains TBD in #18 and controller feedback is tracked in #48. |
| 2026-11-09 | D-21 | The server token/slot reclaim path is implemented. Controller auto-connect is merged (PR #63); real-tablet proof remains pending in #11/#49. |
| 2026-11-09 | D-20 / ADR-0002 | API 19 compatibility validation is pending. Static inventory is merged (#10/PR #44); APK build is merged (PR #63); install, input, reconnect, and hardware checks remain #11/#48/#49. |
| 2026-11-09 | D-23 | Latency has not been measured. The targets remain decided, but the evidence is pending in #14. |
| 2026-11-09 | D-24 / ADR-0003 | The server reconnect and all-disconnected pause path is implemented. The Godot supervisor is implemented (PR #59, D-37); the server-crash launcher remains #50; real-hardware proof remains #49. |
| 2026-11-09 | D-30 | GitHub Pages deployment is live (HTTP 200; Docs run 41847329287). The earlier pending status is resolved; no decision change. |

## Rules

- A `TBD` row blocks implementation of that topic. Timeboxed spikes require an explicit decision entry.
- Changing a `Decided` row requires a new dated entry, not silent editing.
- Superseded rows stay in the log; never delete decision history.
- Link the ADR file in the Decision column when one exists.
- Keep the Open TBD and Validation Items register current; do not leave an open
  item without an owner and a next step.
