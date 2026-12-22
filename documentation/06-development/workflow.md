# Development Workflow

Status: Decided
Last updated: 2026-12-22

## Monorepo Layout

Root npm workspaces (D-49, D-55):

- `apps/worker` — Cloudflare Worker, the `Room` Durable Object, D1 migrations,
  admin scripts, and the static assets the Worker serves.
- `apps/host` — gamemaster page (Preact).
- `apps/controller` — phone controller shell (Preact).
- `games/<id>` — one package per game: `manifest.json`, screen module, optional
  controller module. The first game is `games/proszkowska-drift`.
- `packages/protocol`, `packages/room-core`, `packages/sdk`, `packages/theme` —
  shared protocol, pure room logic, host and controller SDKs, and design tokens.
- `e2e/` — Playwright end-to-end test on `wrangler dev`.
- `documentation/` — source of truth and decision history.
- Tests live next to the code they test (`tests/` or `test/` in each workspace).

D-07 (the `server/`, `game/`, `controller-android/` layout) is superseded by
D-49 to D-51 and D-67.

## Local Commands

Run from the repository root unless a command changes directory. Node 24 or
newer is required.

- Install: `npm ci`.
- Type check every workspace and `e2e/`: `npm run typecheck`.
- Build every front end into the Worker's assets: `npm run build`.
- Unit and Worker tests: `npm test`.
- End-to-end test (after a build): `npm run test:e2e`.
- Run the platform locally: build, then `npx wrangler dev` in `apps/worker`;
  local sign-in secrets are described in
  [`gamemaster-accounts.md`](gamemaster-accounts.md).
- Documentation site: `mkdocs build --strict`.

CI runs the same commands in `.github/workflows/platform.yml` and
`.github/workflows/docs.yml`.

## Team and Responsibilities

The team has four people. Roles are responsibilities, not exclusive ownership.

| Role | Primary responsibility |
|------|------------------------|
| Product / PM | Backlog, acceptance criteria, sprint cadence, risk register, testing coordination, festival operations, demo script |
| Backend / DevOps | Worker and room Durable Object, protocol, accounts, reconnects, CI, deployment |
| Game | Game modules: gameplay, map, movement, collisions, parking detection, scoring, HUD, attract/results |
| Controller / UI | Phone controller shell and host page, touch controls, feedback, visual consistency across controller and display |
| QA (shared) | Everyone tests; PM coordinates the test plan, regression checklist, and acceptance sign-off |

No one merges their own unreviewed change. The PM can review process/docs and
coordinate testing; code review requires a developer.

## Agile Cadence

- **One-week sprints.** The team has unknown and variable availability; short
  sprints keep scope small and feedback frequent.
- **Sprint planning:** 30 minutes at the start of the week. Select a small batch
  from `Ready`, confirm the sprint goal, and check capacity.
- **Weekly demo:** 15 minutes at the end of the week. Show working behavior on
  the real hardware where possible.
- **Retrospective:** 15 minutes after the demo. One thing to keep, one to change,
  one action with an owner.
- **Daily check-in:** asynchronous in the team chat. What moved, what is blocked,
  what is next. No mandatory meeting.
- **Backlog refinement:** continuous; the PM keeps the next two weeks of items
  `Ready`.
- **WIP limit:** one or two active items per person. Finish before starting.
- **Capacity:** record actual availability per sprint for the first two sprints;
  use observed throughput instead of invented velocity.

Sprint reviews and plans are recorded in `06-development/sprint-reviews.md` and
mirrored in GitHub Discussions.

## GitHub Projects

Use GitHub Projects as the single work board, with issues and milestones.

Board: <https://github.com/orgs/PSZLBit/projects/1>.

**Fields:**

- `Status`: Backlog, Ready, In Progress, Review, Test, Done.
- `Priority`: P0 (blocks demo), P1 (MVP), P2 (nice-to-have).
- `Size`: S, M, L (no more than one L per sprint per person).
- `Area`: server (Worker, room, protocol), game, controller (phone and host
  pages), docs, ops, process.
- `Sprint`: one-week iteration. The last one on the board is Sprint 7 (from
  2026-12-07); no sprint is planned after it (2026-12-22).
- `Owner`: one person accountable.
- `Risk`: optional flag for items with hardware/network uncertainty.

Implementation note: GitHub has no custom people field, so `Owner` is the
single assignee on an item. `Risk` is a `Yes`/`No` flag; leave it blank when
the item is not flagged.

**Views:**

- Board by `Status`.
- Table with all fields for planning.
- Roadmap by milestone.
- My Work filtered by owner.
- Bugs filtered by `bug`.

**Milestones:**

- `M0 — Decisions and Spikes` (closed)
- `M1 — Vertical Slice`
- `M2 — Minimum Festival Demo (MFD)`
- `M3 — Festival-ready`
- `M4 — Post-MVP`

M1 to M4 date from the local MVP. They are still open on GitHub, but issues for
the hosted platform do not use them.

**Issue types:** feature, bug, spike, chore, docs. Each issue has a clear
outcome and acceptance criteria. Link every PR to an issue.

## Git and Pull Requests

- `main` is protected by the GitHub ruleset "Main protection": changes need a
  pull request with all review threads resolved, and force pushes and deletion
  are blocked. No direct pushes.
- Install the local hooks from the repository root after cloning:

  ```sh
  ./scripts/setup.sh
  ```

  On Windows, use
  `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1`,
  or run the shell script from Git Bash. It sets the repository-local
  `core.hooksPath` to `.githooks`. The current `pre-push` hook blocks direct
  pushes to `main`; it is a local convenience, not a replacement for GitHub
  rules.

- The ruleset does not require an approval or green CI (checked 2026-12-22), so
  both are up to the author: get a review and wait for CI before merging. Merging
  deploys the platform (D-53), so a red `main` is live.
- Branch names: `feat/<short-name>`, `fix/<short-name>`, `docs/<short-name>`,
  `spike/<short-name>`, `chore/<short-name>`.
- Commit convention: `<type>(<scope>): <summary>`, for example
  `feat(worker): validate input rate`. Types: `feat`, `fix`, `docs`, `test`,
  `chore`, `spike`. Scopes: `worker`, `host`, `game`, `controller`, `protocol`, `docs`, `ops`.
  Summary in imperative English; explain why in the body when it is not obvious.
- Commit small and regularly: one logical change per commit, and commit as soon
  as a coherent step is complete. Do not leave days of work uncommitted. Never
  bundle unrelated refactors, formatting, or generated files.
- Push feature branches, never `main`. Do not force-push a shared branch and do
  not rewrite history after review.
- Keep branches short-lived: days, not weeks. Bring in `main` before review if
  needed, without rewriting published history.
- On a task branch, commit each coherent step without waiting for a separate
  instruction. Pushing, merging, and opening a pull request still require an
  explicit request (D-29).
- One PR should do one thing. Include what changed, why, how it was tested, and
  any AI assistance.
- Do not commit generated artifacts, logs, or local configuration.
- Merge only after review and CI. Delete the branch after merge.

## Working Agreement

- Work in small vertical slices that produce something demoable. Prefer a
  working end-to-end path over a broad unfinished layer.
- **Test-first for pure logic:** game rules, scoring, task assignment, session
  and slot logic, input validation, and protocol parsing. Write the failing test
  first, then the implementation.
- **Manual check first for UI, visual, and hardware behavior:** write the check
  in the issue or in `06-development/testing.md`, then implement and run it on
  the real hardware. Automated UI tests are not required for MVP.
- No behavior change without either an automated test or a documented manual
  verification. A bug fix adds a regression test when practical.
- Do not chase coverage percentages. Cover decisions, boundaries, and edge cases
  that can break a round or an event.
- Stop and ask when blocked, when a TBD blocks the work, or when scope is
  ambiguous. Do not invent a decision, hard-code a TBD, or silently expand scope.
- Prefer the simplest solution that fits the documented design. Do not add
  speculative abstraction, a new dependency, or a new runtime without a decision.
- Keep the board accurate: update the issue status and write blockers in the
  issue/PR, not only in chat.
- Demo on real devices (a phone and the gamemaster's laptop with a display)
  every week when the work touches controller, game, or network behavior.
- Do not commit purchased third-party art assets. Keep them local under
  `games/proszkowska-drift/assets/` (the purchased tileset is ignored by
  `.gitignore`), record provenance in
  `games/proszkowska-drift/assets/CREDITS.md`, and never commit purchase receipts
  or personal data (D-34). Hosting the art assets is #129.

## Definition of Ready

An item can enter a sprint only when:

- The outcome and user value are clear.
- Acceptance criteria are written and testable.
- Dependencies and blocking decisions are resolved, or the item is explicitly a
  spike.
- Size is S or M; L is split.
- A test approach is named.
- One owner is assigned.
- For controller/game work, the target devices and browsers are known.

## Definition of Done

A task is done only when:

1. The change is implemented and focused.
2. Focused automated tests are added or updated where behavior changed.
3. The change was manually verified on the target devices when applicable
   (a real phone, the gamemaster laptop and display, or the deployed Worker).
4. Relevant `documentation/` files are updated with a new `Last updated` date.
5. The decision log or an ADR is updated if a decision changed.
6. A pull request is reviewed by at least one other person and CI is green.
7. The behavior is demoed or recorded.
8. No P0/P1 defect is introduced.
9. Checks that could not run are reported in the PR.

## Spikes

A TBD can block production implementation. To resolve uncertainty, a timeboxed
spike is allowed under D-18:

- Maximum one week; usually one to three days.
- Create a `spike` issue with the question, timebox, and expected output.
- Work on a `spike/...` branch. Spike code is throwaway and is not merged as
  production.
- Record the result in the decision log and the relevant doc, then close the
  spike.
- If the spike changes a decision, add a new dated decision; never edit history
  silently.

## AI-Assisted Work

AI assistance is expected and allowed. The human author remains accountable.

- State in the PR whether AI assisted and what was verified.
- Review AI-generated code like any other code; do not merge code you do not
  understand.
- Run tests and reproduce behavior; do not trust generated claims.
- Never paste secrets, tokens, personal data, or private repository content into
  an external model.
- Check licenses of generated or copied code and assets.
- Keep prompts and generated artifacts out of the repository unless they are
  useful documentation.

## Documentation Protocol

- `documentation/` is the source of truth. Read the router and the relevant
  module before work.
- Update docs in the same PR as the behavior change.
- Bump `Last updated`.
- Add a decision-log row for a decision change; use an ADR for larger decisions.
- Do not describe planned behavior as implemented.
- All artifacts are in English (D-05).

## Testing and CI

See `06-development/testing.md` for the strategy and
`06-development/tooling-plan.md` for the tooling and quality gates. CI runs the
Platform job (type check, build, Vitest, Playwright) and the documentation
build. Use free-tier GitHub Actions and cache dependencies. Report any check
that cannot run.
