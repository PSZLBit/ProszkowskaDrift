# Phaser Migration Plan

Status: Decided
Last updated: 2026-12-19

This plan executes the decision in
[ADR-0005](../05-architecture-decisions/adr-0005-phaser-game-client.md)
(D-43, Decided 2026-12-09). Until the cutover (P8), the implemented game is the
Godot 4 project in `game/`, and the rest of the documentation describes it.

> **Superseded in part (D-63, 2026-12-19):** the hosted platform (ADR-0006)
> took over the Phaser port. In H6 the Phaser logic moved to
> `games/proszkowska-drift` and runs as a hosted game module; the local Phaser
> client (`game/src/main.ts`, the v1 server connection, and the Node tooling in
> `game/`) is removed. P7 and P8 do not run: Godot stays the local client
> until the hosted cutover (H8), which removes it. P2–P6 below are the record
> of the port.

Scope: the game client only (`game/`). Unchanged: `server/` (Go),
`controller-android/` (Kotlin), the protocol in `protocol.md`, and the session
rules in ADR-0003.

## Goals and Non-Goals

Goals:

- Let an AI agent change, type-check, test, build, and visually check the game
  without a GUI editor.
- Keep behavior identical to the Godot client for the MFD baseline (D-38) and
  the scoring rules, verified by parity tests.
- Keep the 60 FPS and ≤100 ms targets (D-23).

Non-goals:

- No new gameplay: no racing, drift, extra task types, or new maps (D-26).
- No change to the wire protocol or server authority.
- No rewrite of the scoring model. The port keeps the MFD formula and worked
  examples.

## Phases

Each phase has an exit criterion. A phase that fails its criterion stops the
migration and is recorded in the decision log.

**Progress (2026-12-09, branch `feat/game-phaser-scaffold`):** P2 scaffold
(Vite, strict TypeScript, Vitest) is in `game/`. P3 pure logic is ported with
tests: round clock, slot input store, MFD score model, protocol parsing and
validation, parking detector, task assignment, and task manager (84 tests).
Still open in P3: the pure-logic test list in the parity table is not complete
(map layout and markers beyond the spot data, round lifecycle, HUD formatting).

P4 (network connection) is ported: handshake, heartbeat, reconnect with backoff,
fatal errors, per-slot input, and host commands, with 25 unit tests. A gated
integration test (`PD_SERVER_INTEGRATION=1`) passes against the Go server with
four fake controllers: join, start, input, pause, resume, reset, and kick. The
round orchestration that Godot's `server_input.gd` also does (task manager,
scores, board, clock, early finish) moves to P6 and is not yet ported.

P5 (map, render, and car) is ported in code: the car model
(throttle, brake, coast, steering, speed bumps D-41, wall and planter contact
with per-axis slide) and the MFD layout are unit-tested, and the Phaser scene
draws the map and four cars with the "Large Parking Lot" sheets B-01, B-03, and
B-05, or with the committed placeholders when the local pack is missing (D-48).
Car physics is decided by D-45. Verified by hand in the browser: the map
renders, and P1 drives north from its spawn and stops at the wall (primitive
art, before D-48); on 2026-12-15 the D-48 render was checked at 1920×1080 with
the pack (3 of 3 sheets) and without it (0 of 3 sheets, placeholder art, no
console errors). Not yet verified: driving and rotation of the car sprite with
the D-48 art, speed-bump behavior on screen, handling parity with Godot
(playtest, P7), and the laptop/TV checks.

P6 (round lifecycle and HUD) is ported in code: `RoundController` handles start,
pause, resume, reset, end, kick, early finish, expiry, connection loss, and the
F12 debug round, and it sends task_result and round_result. The HUD (D-46) shows
the timer, state line, scoreboard, results panel, and notices, and the host keys
Enter, P, and R send host requests. Unit tests cover the lifecycle (227 unit tests
in total; the 6 integration tests run with `PD_SERVER_INTEGRATION=1`). Checked by
hand: F12 starts a round and the HUD shows it, with P1 drawn solid and the absent
cars faded. Not yet checked: a full round with four real controllers against the
Go server, the results panel on screen, and the disconnect behavior with the real
server. Fixed 2026-12-14: a lost server connection abandons the round (the server
resets to `attract`: the clock stops, the scores and tasks are cleared, and no
results are sent for the old round), cars hold still and hits are not counted
outside `playing`, and a slot that joins mid-round no longer blocks the early
finish. Also 2026-12-14: completion times use the round clock, a disconnected car
stops at once, absent cars are faded and a kicked car respawns, the ended phase
asks for a server restart, and Enter restarts a finished debug round. The Godot
client remains the implemented game until P7 and P8.

### P0 — Documentation and decision (done 2026-12-09)

- ADR-0005 and this plan are `Decided`; D-43 entry in the decision log; Godot
  references marked as current until cutover.
- **Exit:** met. The team decided on 2026-12-09 (D-43). Owner and start date for
  the P1 spike are still to be recorded in the decision log.

### P1 — Spike (waived by D-44)

Waived 2026-12-09: the team starts MVP implementation directly at P2. The steps
below are kept as the original plan; the measurements they describe are taken at
P7 and in the target-laptop checks.

- Branch `spike/phaser-car-physics`, throwaway. Four cars on the MFD map in
  Phaser, one car physics approach, a fullscreen page, and input from the
  existing Go server (or the fake client in `server/`).
- Measure render (FPS p50/p95, worst frame), input-to-visible latency, handling
  parity against `game/scripts/car.gd`, and kiosk behavior. Record results in
  the decision log, with the physics choice and the host shell choice.
- **Exit:** every measurement in ADR-0005's spike gate is recorded. Pass → P2
  starts; fail → a new dated D-43 entry (abandon or change the plan), Godot stays.

### P2 — Scaffold (starts now, D-44)

- `game/` as a Vite + TypeScript project with strict mode, Vitest, and Playwright
  smoke. A Node CI job runs next to the Godot job.
- Tooling versions pinned and recorded in `tooling-plan.md`.
- **Exit:** type check, unit tests (empty suite passes), build, and a Playwright
  "page loads" smoke run in CI. Status (2026-12-11): the Node job and the smoke
  (page loads, four cars, F12 round, no console errors) are in place; the screenshot
  comparison is still open.

### P3 — Pure logic, test-first

Port the pure modules first. Write the Vitest test before the implementation
(D-28), using the same expected values as the Godot tests.

- Protocol envelope parsing, version rejection, payload validation, and fatal
  error classification.
- Slot-keyed input store: per-slot timeout (500 ms), sequence filter, clearing
  one slot without affecting others.
- Round clock: phase transitions, pause/resume, expiry, custom length, invalid
  ticks ignored.
- Score model: MFD formula, worked examples, ties (completed first, then score,
  fewer collisions, faster completion, lower slot), live collision counts,
  idempotent completion, NaN/Inf rejection, clamping.
- Task assignment and task manager: exclusive spot assignment, rotation order,
  auto-skip.
- Parking detector: corner test against the spot, hold time, speed gate, and
  the D-42 margins.
- **Exit:** Vitest covers every row of the parity table below; numbers match the
  Godot test expectations.

### P4 — Network client

- Port `server_input.gd` (WebSocket handshake, heartbeat, reconnection with
  backoff, token handling, fatal errors) to a TypeScript client.
- Test against the Go server test harness and the fake clients under `server/`.
- **Exit:** the single-car and four-car paths from the Godot scaffold (D-32,
  D-24) pass against the Go server, including pause/kick/reset.

### P5 — Map, render, and car

- MFD map data (`mfd_map.gd` → TypeScript data module), tilemap rendering
  (`mfd_tilemap.gd`), car physics on the chosen approach, speed bumps (D-41),
  and the art swap for the purchased tileset when the local folder exists.
- Tileset generation moves to a Node build step, or is replaced by Tiled JSON
  (open item in ADR-0005). Implemented instead (D-48): no generated tileset;
  sheets are picked at build time with `import.meta.glob`, tiles are drawn per
  cell, and markings are painted on the map rects. Placeholders stay committed (D-39 pattern); the
  purchased pack stays local (D-34).
- Playwright screenshot checks against committed reference images created from
  placeholders only.
- **Exit:** the MFD map renders with four cars, the bays and spawn points match
  the Godot markers, and the frame-time check from P1 still holds.

### P6 — HUD, attract, results, and host keys

- Port `hud.gd` (timer, score rows, results on expiry, stale-result hiding),
  attract mode, and round lifecycle (start, park, early finish, reset, expiry,
  disconnect, invalid-start rejection, F12 serverless debug round).
- Host keys in the page send host requests to the server (the server validates
  and broadcasts them, as today).
- **Exit:** the round lifecycle tests from the Godot suite have TypeScript
  equivalents and pass.

### P7 — Parity gate

- Record one scripted round as an input sequence. Run it on the Godot client
  and on the Phaser client. Compare per-slot task status, collision counts,
  completion order, and final scores. The tolerance is recorded with the result.
- Manual checks on the target laptop and TV: FPS, tearing, readability at
  viewing distance, fullscreen, key capture, reconnect during a round.
- **Exit:** the replay comparison has no unexplained difference, and the manual
  checks are recorded in `testing.md` with date, browser version, and laptop OS.

### P8 — Cutover

- Remove `project.godot`, `*.tscn`, `*.gd`, `tests/run_tests.gd`, `tools/`, and
  Godot-specific ignore rules (`/game/.godot/`, `/game/tilesets/` if no longer
  generated) only after P7 passes. Ignore rules for the purchased pack stay.
- Replace the Godot CI job; update the supervisor (D-37) to the chosen host shell
  and serving approach.
- Update every document in the list below in the same change.
- **Exit:** CI is green without Godot; the supervisor starts and restarts the
  new host; D-43 is `Implemented`; ADR-0005 is `Implemented`; ADR-0001 has a
  dated note that its game-client part is superseded.

## Module Map (GDScript → TypeScript, proposed)

Names are proposals. Final paths are set in P2. Line counts are the Godot files
as of 2026-12-09.

| Godot file | Lines | Proposed TypeScript module | Notes |
|---|---:|---|---|
| `scripts/server_input.gd` | 935 | `src/net/serverInput.ts` | WebSocket client, heartbeat, reconnect, token. Largest port. |
| `scripts/score_model.gd` | 263 | `src/scoring/scoreModel.ts` | Keep the MFD formula unchanged. |
| `scripts/task_manager.gd` | 224 | `src/tasks/taskManager.ts` | Auto-skip and exclusive assignment. |
| `scripts/hud.gd` | 175 | `src/ui/roundText.ts` (text rules); HUD objects in `src/render/mfdScene.ts` | Phaser text objects (D-46). |
| `scripts/car.gd` | 167 | `src/sim/car.ts` | Custom arcade model with SAT overlap (D-45). |
| `scripts/game_protocol.gd` | 163 | `src/protocol/messages.ts` | Same error classes; fixtures shared with Go tests. |
| `scripts/mfd_tilemap.gd` | 158 | `src/render/mfdTilemap.ts` | Phaser tilemap from the layout. |
| `scripts/mfd_map.gd` | 117 | `src/map/mfdMap.ts` | Layout, spots, spawns, bumps (D-38, D-41). |
| `scripts/round_clock.gd` | 97 | `src/round/roundClock.ts` | |
| `scripts/parking_lot_map.gd` | 95 | `src/map/parkingLotMap.ts` | Check whether MFD replaces it; retire if so. |
| `scripts/parking_lot_tileset_builder.gd` | 97 | build step in `tools/` (Node) | Only if placeholders are still used. |
| `scripts/parking_detector.gd` | 81 | `src/parking/parkingDetector.ts` | D-42 margins. |
| `scripts/slot_input_store.gd` | 75 | `src/input/slotInputStore.ts` | 500 ms timeout, sequence filter. |
| `scripts/parking_lot_art.gd` | 67 | `src/render/artSheets.ts`, `src/render/artUrls.ts` | Build-time selection per sheet: the local purchased sheet when present, else the committed placeholder (D-39, D-48). |
| `scripts/target_spot.gd` | 53 | `src/map/targetSpot.ts` | Beacon highlight. |
| `scripts/task_assignment.gd` | 45 | `src/tasks/taskAssignment.ts` | |
| `scenes/*.tscn` (315 lines) | — | `src/scenes/*.ts` | Scenes become code; no editor step. |
| `project.godot` | — | `package.json`, `tsconfig.json`, `vite.config.ts` | Display settings: 1920×1080, fullscreen. |
| `tests/run_tests.gd` | 1613 | `tests/**/*.test.ts` (Vitest) | One test file per area; see the parity table. |

## Parity Table

Every row must have a Vitest test before the Godot counterpart is removed.

| Area (Godot suite, `testing.md`) | Vitest target | Parity source |
|---|---|---|
| Protocol envelope, version, payload, fatal errors | `protocol.test.ts` | `game_hello`, `config` validation |
| Slot-keyed input, timeouts, sequence reset | `slotInputStore.test.ts` | per-slot timeout |
| Car throttle, brake, coast, steering | `car.test.ts` | handling parity (spike gate) |
| Map layout and markers | `mfdLayout.test.ts` | 40×22 layout, four spawns, four bays |
| Round clock | `roundClock.test.ts` | phase transitions, expiry |
| Score model | `scoreModel.test.ts` | worked examples, tie order |
| Task assignment and manager | `taskManager.test.ts` | exclusive rotation, auto-skip |
| Parking detection | `parkingDetector.test.ts` | D-42 hold and margins |
| HUD text formats | `roundText.test.ts` | timer format, board and result rows |
| Round lifecycle | `roundController.test.ts` | start/park/reset/expiry/connection loss |
| Art swap with missing pack | `artSheets.test.ts` | purchased sheet per file when installed, else the placeholder; frames on the 48 px grid (D-48) |
| Host keys | `roundController.test.ts` | `hostKeyCommand` mapping; key repeat is checked by hand in the scene |

## Checks Added by This Plan

Automated (after P2):

- Type check (`tsc --noEmit`, strict).
- Vitest unit tests for pure logic (test-first, D-28).
- Playwright smoke: page loads, four cars render, no console errors, one
  screenshot compared with a reference made from placeholders.

Manual (recorded in `testing.md` before cutover):

- FPS and frame-time on the target laptop at 1920×1080 fullscreen, with four
  cars moving (P1 and P7).
- Input-to-visible latency with the four controllers (#14).
- Fullscreen and key capture in the chosen browser or shell (P1 and P7).
- Reconnect during a round, pause/resume/reset/kick from the host (P6 and P7).

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Car handling in Phaser does not match the Godot tuning | Medium | High | P1 spike measures parity; a replay compares outcomes in P7. |
| 60 FPS not reached on the target laptop with four cars | Low–Medium | High | P1 measures p95 and worst frame; if it fails, abandon or change the host shell. |
| Browser fullscreen or key capture differs across OS and versions | Medium | Medium | Pin the browser version used in festival; check on the target laptop (P1, P7). |
| Migration takes longer than the delivery window | Medium | High | Godot stays the working client until P7 passes; no cutover on a partial port. |
| Port introduces scoring or timing differences | Medium | High | Parity table and scripted-replay comparison (P7). |
| Supervisor change in the Go server breaks the festival launch path | Medium | High | Change only in P8, with the crash-recovery drill (#15) repeated. |

## Documentation to Update at Cutover

Every item below is either updated in the cutover change or explicitly left
as a historical record (for example, the Godot-era entries in the decision log
and sprint reviews stay as history).

- `05-architecture-decisions/decision-log.md`: D-43 → Implemented; open items closed.
- `05-architecture-decisions/adr-0001-mvp-architecture.md`: dated note on the
  game-client part.
- `05-architecture-decisions/tech-stack-options.md`: section 6 updated.
- `06-development/architecture.md`: game component, stack diagram, packaging,
  local commands, the Game scaffold section.
- `06-development/protocol.md`: the reference to `game/project.godot` (line
  near 493).
- `06-development/testing.md`: "Godot Tests" becomes "Game Tests"; commands.
- `06-development/workflow.md`: monorepo layout and game test commands.
- `06-development/tooling-plan.md`: Godot job → Node job; download caching.
- `06-development/roadmap.md`: E3 heading and items.
- `04-product/requirements.md`: FR-S01, FR-S06, and the Game section heading.
- `02-game-domain/domain-overview.md` and `01-vision-scope/vision-scope.md`:
  stack statements.
- `00-meta/glossary.md`: the Game term.
- `README.md` (root) and `documentation/README.md`: stack and commands.
- `game/assets/CREDITS.md`: only if the asset pipeline changes.

Historical records stay: sprint reviews, the Godot-era decision entries, and
ADR-0002's note on a Godot Android export (a rejected option).

## Open Items

Also listed in the open register in `decision-log.md`:

- Host shell: kiosk browser or Electron.
- Serving the bundle: Go static handler or separate server; supervisor impact.
- Tooling pins (Node, TypeScript, Vite, Vitest, Playwright).
- Map authoring tool (Tiled JSON or code-only).
- Delivery date after the 2026-11-24 festival entry in D-31.
