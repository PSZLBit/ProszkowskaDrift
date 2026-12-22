# ADR-0005: Game Client Moves to Phaser 3 and TypeScript

Status: Superseded
Last updated: 2026-12-22
Date: 2026-12-09
Owner: Brzana

> **Superseded by ADR-0006 (D-63) and D-67 (2026-12-21): the Phaser game logic moved to `games/proszkowska-drift` as a hosted game module, the local Phaser client was never cut over, and Godot was removed. P7 and P8 did not run. The text below is kept as history.**

This ADR records the team decision (D-43, 2026-12-09) to change the game client
named in ADR-0001 and D-22. Until the migration cutover (phase P8 in the
migration plan) the implemented game client is still Godot 4 (`game/`). Docs
that describe the current code keep saying Godot.

## Context

ADR-0001 chose Godot 4 for `game/`. The implemented client is a Godot 4.7.2
project with GDScript: 16 scripts (about 2,000 lines), 315 lines of scenes, and
a headless test runner (`game/tests/run_tests.gd`, about 1,600 lines).

The project is developed largely with AI assistance (see D-27 and the AI
disclosure rule). The main reason for this change is development speed and
verification by the agent. Factors:

- **Language signal and checking.** TypeScript in strict mode gives type errors
  and tests in seconds, without an editor. GDScript has less training material
  and weaker static checks.
- **Verification loop.** `tsc`, Vitest, and the Vite build run headless.
  Playwright can load the running game in a browser and capture screenshots for
  visual review by the agent and the team.
- **Text-only content.** Maps can be Tiled JSON or code. Godot needs an editor
  import step (`godot --import`) and produces `.import`, `.uid`, and `.godot/`
  cache files. Some of these are ignored by Git.
- **Scope of the change.** Only the display/simulation client changes. The Go
  server, the protocol in `06-development/protocol.md`, the Kotlin controller
  (ADR-0002), and the session rules (ADR-0003) do not change.

Constraints that stay in force:

- 60 FPS display, 20–30 Hz input, and at most 100 ms input-to-visible response
  (D-23).
- Server authority for session actions and input validity; the game simulates
  and scores (D-22).
- In-memory state only; no accounts, names, or personal data (D-25); offline
  operation (FR-S09).
- Purchased art stays local and out of Git (D-34); committed placeholders keep
  CI and fresh clones working (D-39).

ADR-0001 rejected a browser game (option 3) because the game needs a reliable
local render and physics loop, and the team would have to learn three runtimes.
This ADR reopens that choice. Phaser is a mature 2D engine on a browser render
loop, so the spike below must show the render and physics targets on the target
laptop. The team's TypeScript experience is an assumption and needs to be
confirmed by the team before the spike starts.

The delivery calendar in D-31 (festival 2026-11-24) is already past at the date
of this ADR. The next delivery target is not set here and is an open item.

## Options Considered

1. **Stay on Godot 4 (GDScript) and improve agent tooling.** Headless tests and
   the `godot_ai` MCP helper already exist (the helper is local and ignored by
   Git). *Pros:* no migration; existing code and tests keep working. *Cons:*
   weaker training signal for GDScript; editor-driven import; more generated
   files.
2. **Phaser 3 + TypeScript in a fullscreen browser page (selected; spike and
   parity gates apply).** *Pros:* strict types; headless tests and build; text-only maps;
   Playwright visual checks; no engine editor in the agent loop. *Cons:* about
   2,000 lines and 1,600 lines of tests to port; a physics approach is needed
   (Arcade Physics has no tyre-slip model out of the box); browser fullscreen and
   update behavior on the laptop must be checked.
3. **Unity (C#).** *Pros:* large ecosystem and tooling. *Cons:* editor-centred
   workflow; YAML scenes are hard for agents to edit; batch builds are slow; a
   heavy install for a festival laptop.
4. **Electron shell around the Phaser build.** A variant of option 2 with a
   pinned Chromium, controlled fullscreen, and packaging. *Cons:* adds a runtime
   and a packaging step. Kept as an open item (see below), not selected.
5. **Other engines.** Rust engines (Bevy) are excluded by the working
   guidelines. Defold (Lua) has weaker agent training signal and adds another
   runtime. Rejected.

## Decision

Decided by the team on 2026-12-09. The spike gate below is waived by D-44, so
the scaffold (P2) starts directly; the parity gate (P7) must pass before the
cutover (P8).

Decision content:

- `game/` moves from Godot 4 to **Phaser 3 + TypeScript** (strict mode),
  bundled with **Vite**, unit-tested with **Vitest** (pure logic first), and
  smoke-tested with **Playwright** (page load, four cars rendered, screenshots).
- The game runs as a **fullscreen browser page** on the laptop that drives the
  TV/monitor. The host keys that are currently captured in the Godot window are
  captured in the page and sent to the server as host requests.
- The Go server, the WebSocket + JSON protocol, the Kotlin controller, and the
  session lifecycle are unchanged. The authority split is unchanged: the server
  validates input and host commands; the game simulates, detects parking, and
  scores.
- The purchased Large Parking Lot pack stays local-only (D-34). Committed
  placeholders keep CI working (D-39 pattern). Map authoring tool: open item.
- After the migration, the language set is Go, TypeScript, and Kotlin. GDScript
  is removed. Until then, the GDScript set in ADR-0001 stays in force.

### Spike gate (D-18), waived by D-44

The spike is waived (D-44). Its measurements are taken instead at the P7 parity
gate and the target-laptop checks in `testing.md`. The rest of this section
describes the original plan and is kept for the record. The spike was to be
throwaway code on a branch named `spike/phaser-car-physics`. It is
not merged as production. It must measure, on the target laptop, in the
fullscreen browser page:

- **Render:** four cars and the MFD map at 1920×1080 hold 60 FPS on average, with
  the frame-time distribution recorded (p50, p95, worst frame).
- **Latency:** input-to-visible at or below 100 ms, measured with the same
  method as #14, against the Go server.
- **Handling parity:** four independent cars drive with handling that is
  comparable to the current `game/scripts/car.gd` tuning. Judged by playtest
  and by a scripted input replay; the replay is recorded in the decision log.
- **Kiosk behavior:** fullscreen, key capture, and no browser UI on the target
  laptop.

If any check fails, the spike result is recorded in the decision log, the
migration is abandoned or changed by a new dated entry, and Godot stays the
client. This ADR is then superseded.

## Open Items (not decided here)

- **Host shell:** kiosk browser (Chrome or Edge, fullscreen) or Electron.
- **Serving the bundle:** Go serves the built files on localhost, or a separate
  static server runs. This changes the supervisor in D-37, which currently
  starts the Godot process.
- **Car physics:** Arcade Physics with a custom tyre model, Matter.js, or a
  custom model in TypeScript.
- **Tooling pins:** Node LTS, TypeScript, Vite, Vitest, Playwright. A dependency
  needs a decision before it is added; these are pinned only after this ADR is
  `Decided`.
- **Map authoring:** Tiled JSON or code-only maps.

## Consequences

- **Code:** `game/` becomes a Vite/TypeScript project (`package.json`,
  `tsconfig.json`, `vite.config.ts`). The Godot files (`project.godot`,
  `*.tscn`, `*.gd`, `tests/run_tests.gd`, `tools/`) are removed in the cutover
  step, after parity tests exist.
- **Server:** the supervisor in `server/internal/supervisor` (D-37) must
  start and watch the chosen host shell instead of Godot. The protocol and
  session logic are unchanged. The Go change is tracked in the migration plan.
- **CI:** the Godot job in `.github/workflows/game.yml` is replaced by a Node job
  (type check, Vitest, build, Playwright smoke). Godot is not downloaded in CI
  after the cutover.
- **Docs:** every Godot reference is updated in the cutover change. The list is
  in [`phaser-migration-plan.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/06-development/phaser-migration-plan.md#documentation-to-update-at-cutover) (removed by D-71; link to Git history).
- **Risks:** browser fullscreen and rendering differ across laptop OS and
  browser versions; this must be checked on the target laptop. The migration can
  slip; Godot stays the working client until the parity gate passes.
- **Process:** the change touches the stack, so it needs a dated decision
  (D-43) and this ADR (D-36). D-43 is now Decided, which is the decision AGENTS.md
  requires for a new game engine. AGENTS.md already records D-43 and D-44 and
  the layout; it still names Godot as the implemented client until cutover (P8).

## Links

- D-22 (stack and boundary), D-23 (latency targets), D-43 (this proposal)
- [`adr-0001-mvp-architecture.md`](adr-0001-mvp-architecture.md) — the decision this proposal revisits
- [`tech-stack-options.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/05-architecture-decisions/tech-stack-options.md#6-game-client-revision-2026-12-09-d-43) — option comparison (Git history, D-71)
- [`06-development/phaser-migration-plan.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/06-development/phaser-migration-plan.md) — phases, module map, test port (Git history, D-71)
- [`06-development/architecture.md`](../06-development/architecture.md), [`06-development/protocol.md`](../06-development/protocol.md)
