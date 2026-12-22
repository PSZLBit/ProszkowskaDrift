# Documentation — Source of Truth

Status: Decided
Last updated: 2026-12-22

![Proszkowska Drift banner](assets/banner.png)

> All project artifacts are in English. This folder is the source of truth.
> Code implements what is described here. Chat history does not override this folder.

Published copy: <https://pszlbit.github.io/ProszkowskaDrift/>. The files in this
folder remain the source of truth.

## Status Legend

- `Draft` — under discussion, do not implement as final.
- `Decided` — agreed by the team, ready to implement.
- `Implemented` — agreed and reflected in code.
- `Superseded` — replaced by a later decision; kept for history.
- `TBD` — open question, explicitly not decided yet.

Every document must start with:

```text
Status: Draft | Decided | Implemented | Superseded
Last updated: YYYY-MM-DD
```

## Router — What To Read First

Always read this file plus `00-meta/documentation-rules.md` and
`00-meta/glossary.md` first.

| Task | Read first |
|------|------------|
| Current state of the project | `06-development/project-status.md` |
| Any coding task | This file + module file(s) + glossary + open decisions in `05-architecture-decisions/decision-log.md` + `06-development/architecture.md` + `06-development/protocol.md` |
| New feature / requirement | `01-vision-scope/vision-scope.md`, `04-product/requirements.md`, relevant file in `02-game-domain/` and `03-players-sessions/` |
| Game rules, scoring, round flow | `02-game-domain/domain-overview.md`, `02-game-domain/game-design.md`; for the second game `02-game-domain/super-bash-folds.md`, for the third `02-game-domain/army-rush.md` |
| Players, slots, permissions, reconnect, privacy | `03-players-sessions/roles-sessions.md` |
| Tech stack, transport, engine, hosting | `05-architecture-decisions/decision-log.md`, ADRs, `06-development/architecture.md` |
| Hosted platform design and the pivot | `06-development/architecture.md`, `05-architecture-decisions/adr-0006-hosted-web-platform.md`, `05-architecture-decisions/adr-0007-typescript-cloudflare-pivot.md` |
| Gamemaster accounts, invitations, OAuth apps | `06-development/gamemaster-accounts.md` |
| Protocol messages | `06-development/protocol.md` (version 2; implemented in `packages/protocol`) |
| Git, tests, Agile, AI workflow | `06-development/workflow.md`, `06-development/testing.md`, `06-development/roadmap.md` |
| Sprint reviews and plans | `06-development/sprint-reviews.md` |
| Tooling, hooks, CI quality gates | `06-development/tooling-plan.md` |
| Event hardware and supported browsers | `06-development/hardware-inventory.md` |
| Event setup and recovery | `06-development/festival-operations.md` |

## Map

- `00-meta/` — how to write docs, glossary, history notes.
- `01-vision-scope/` — vision, MVP scope, success criteria, non-goals.
- `02-game-domain/` — game concept, detailed game design, session lifecycle,
  real-time constraints.
- `03-players-sessions/` — player/host/spectator roles, slots, connection and
  reconnect rules, session privacy.
- `04-product/` — functional and non-functional requirements per component.
- `05-architecture-decisions/` — decision log and ADRs.
- `06-development/` — [project status](06-development/project-status.md),
  architecture, protocol, workflow, testing, tooling plan, roadmap, sprint
  reviews, festival runbook.
- `_templates/` — templates for ADR, decision entry, feature spec.

## Update Rule

After every code or decision change, update the relevant document(s), bump
`Last updated`, and add an entry to `05-architecture-decisions/decision-log.md`
if a decision changed. A change without a docs update is incomplete.

Superseded decisions and ADRs stay. Finished or superseded plans may be removed
once their valid content is in a current document (D-71).

## Current Decisions at a Glance

- First game: top-down 2D parking time attack (D-19). Second game: Super Bash
  Folds, a platform fighter for one or two players (D-68). Third game: Army
  Rush, two armies running through gates into a battle (D-70).
- Platform (D-49 to D-52, implemented; cutover D-67, 2026-12-21): hosted web
  platform on Cloudflare Workers + Durable Objects in TypeScript, host page in
  the gamemaster's browser, phone controllers chosen per game, protocol version
  2; [ADR-0006](05-architecture-decisions/adr-0006-hosted-web-platform.md). The
  local Go + Godot + Android stack (D-22, D-20, D-21) is retired; ADR-0001 to
  ADR-0003 and ADR-0005 are kept as history. Why and how the stack changed:
  [ADR-0007](05-architecture-decisions/adr-0007-typescript-cloudflare-pivot.md).
- Accounts: gamemasters are invite-only with GitHub sign-in (D-54, D-58);
  players have none.
- Real-time: 60 FPS, 20–30 Hz input, ≤100 ms target (D-23).
- State: room state only, deleted at room end; no player accounts or personal
  data (D-25, D-54, D-65).
- Delivery: one-week sprints, GitHub Projects, DoR/DoD, CI (D-27).
- Working agreement: English artifacts, small regular commits with
  conventional prefixes, test-first for pure logic (D-28).
- Commit cadence: commit each coherent step on a task branch; push, merge, and
  PR only on explicit request (D-29).
- Docs publishing: read-only MkDocs site on GitHub Pages; `documentation/`
  remains the source of truth (D-30).
- Assets: purchased third-party art stays out of Git; local copies only, with
  provenance in `games/proszkowska-drift/assets/CREDITS.md` (D-34); hosting
  them for the web game is #129.
- MFD gameplay baseline: one task per player, four-spot map, 180 s round,
  time/precision/collision score (D-38, [ADR-0004](05-architecture-decisions/adr-0004-host-command-roundid.md)).
- Open: controller input scheme and feedback (D-14), real-phone latency and
  quota figures (D-23), and game art hosting (#129). The full register with
  owners and next steps is in
  [`05-architecture-decisions/decision-log.md`](05-architecture-decisions/decision-log.md#open-tbd-and-validation-items).
