# Agent Instructions

## Project Context

Proszkowska Drift (working title) is a hosted multi-game party platform whose
first game is a top-down arcade parking time attack. A gamemaster signs in
(invite-only, GitHub) and opens the host page in a browser; the page is the game
screen on a TV or monitor and shows a QR code. One to four players join with
their own phones and get a controller chosen for the game. Players complete a
sequence of parking tasks in three-minute rounds and score points for speed,
precision, and clean driving. No player accounts and no personal data of
players. Drift and racing are post-MVP.

Monorepo layout (root npm workspaces, D-49 to D-51, D-67): `apps/worker`
(Cloudflare Worker + `Room` Durable Object), `apps/host` (gamemaster page),
`apps/controller` (phone controller shell), `games/<id>` (game packages; the
first is `games/proszkowska-drift`), `packages/{protocol,room-core,sdk,theme}`,
`e2e/`, and `documentation/`. The local system (Go server, Godot game, Android
tablets, `controller-android/`) was retired at the cutover (D-67); ADR-0006 and
`documentation/06-development/architecture.md` describe the platform.

What works, what is missing, and what is not verified is in
`documentation/06-development/project-status.md`.

## Current Decisions

- D-19: top-down 2D parking time attack; 1–4 independent players; fixed map;
  five tasks per player; environment collisions only.
- D-23: 60 FPS display, input at most 30 Hz, ≤100 ms input-to-visible target.
- D-24: a disconnected car stops and its slot is reserved; all-disconnected
  pauses; late join is between rounds.
- D-25: transient state only; no player accounts, photos, or personal data
  (amended by D-54 for gamemasters and D-65 for ephemeral player names).
- D-27: one-week sprints, weekly demo/retro, GitHub Projects, DoR/DoD, peer
  review, CI, AI-assistance disclosure.
- D-28: working agreement: English artifacts, small regular commits with
  conventional prefixes, test-first for pure logic, tests or documented manual
  checks for behavior changes.
- D-29: on a task branch, commit each coherent step without waiting; pushing,
  merging, and opening a PR still require an explicit request.
- D-30: project docs are published as a read-only MkDocs site on GitHub Pages;
  `documentation/` remains the source of truth.
- D-34: purchased third-party art stays out of Git; credits in
  `games/proszkowska-drift/assets/CREDITS.md`; hosting it for the web game is
  issue #129.
- D-43/D-45/D-46: the game is Phaser 3 + TypeScript (strict), built with Vite,
  tested with Vitest and Playwright; custom arcade car model, HUD drawn in the
  scene. Its local client is superseded by D-63.
- D-49: hosted multi-game platform; host page in the gamemaster's browser is
  the screen and room owner; phones join by QR code; hosted-only; tablets and
  `controller-android/` retired at cutover.
- D-50: backend on Cloudflare Workers + Durable Objects (free plan), in
  TypeScript; one Durable Object per room; Worker serves bundles as Static
  Assets; Go server ported and removed at cutover.
- D-51: games are packages `games/<id>/` with a manifest, a screen module, and a
  declarative controller layout or a custom controller module loaded on demand.
- D-52: protocol version 2 (`06-development/protocol.md`); version 1 was
  removed at the cutover.
- D-55: the protocol v2 contract is final and implemented in
  `packages/protocol` (root npm workspaces): controller input `seq` in the
  envelope, derived layout input keys, custom `inputSchema`, manifest rules.
- D-56: room logic is the pure `packages/room-core` reducer (effects out,
  hashed tokens, JSON snapshot); no controller idle timeout in v2.
- D-57: H3 in two PRs; `apps/worker` Worker + Room Durable Object, D1
  sessions keyed by a hashed cookie id, per-account rate limit, manifests in
  `games/<id>/`; worker tests with `@cloudflare/vitest-plugin` on Vitest 5.
- D-58: gamemaster sign-in is GitHub only (PSZLBit-owned OAuth apps, PKCE);
  invitations and account deletion by admin scripts in `apps/worker/scripts`,
  plus self-service `DELETE /api/account`; 30-day sessions; `Origin` check on
  cookie-authenticated requests. Runbook: `06-development/gamemaster-accounts.md`.
- D-59: sign-in hardening: GitHub token revoked after use, invitations of
  existing users used up, old session ended on sign-in, sign-in routes `GET`
  only, 60 requests per minute per client IP on auth and session routes.
- D-60: phone controller shell `apps/controller` (Preact, Vite 8) built into
  the Worker's assets under `/play/` and served for `/j/<code>`;
  `packages/sdk` with the reconnecting connection and send-on-change
  scheduler (30 Hz, 4 Hz keepalive, `playing` only); control value ranges are
  in `protocol.md`.
- D-61: host page `apps/host` (Preact, `qrcode-generator`) built into the
  Worker's assets under `/host/` and served for `/`: sign-in gate, lobby, QR
  code, players, kick, round controls, fullscreen, host resume from
  `sessionStorage`; manifests may name a `screen` module, otherwise a built-in
  test screen; `HostConnection` and `HostSdk` in `packages/sdk`; Playwright
  end-to-end test in `e2e/` on `wrangler dev`.
- D-62: `room_state` slots carry `reserved`; the host page checks `/api/me`
  when its room stays unreachable and offers Leave room.
- D-63: H6 moved the Phaser game to `games/proszkowska-drift` as a hosted
  `GameModule` (screen `src/screen.ts`); the local Phaser client is removed and
  P7/P8 are superseded by H8; layout feedback `{status, vibrate}` on phones;
  `?roundSeconds=` on the host page; F12 debug round only while nobody is
  connected; no host keys; a reported `ready` clears the round.
- D-64: H7 pre-deploy review: shell pages send frame, MIME-sniffing, and
  referrer hardening headers (Worker and `public/_headers`); Workers Builds
  root `/apps/worker/`, build `cd ../.. && npm ci && npm run build`, deploy
  `npx wrangler deploy`, preview builds off; free-plan quota abuse is an
  accepted risk with Workers Paid as the fallback.
- D-65: hosted players may give an optional ephemeral name (at most 12
  characters, room state only, never in D1, logs, or phone storage); amends
  D-25 for that field. Asked for on the phone's join screen, shown in the lobby
  and phone header; not yet in the game's scoreboard.
- D-66: hosted platform look: white, cobalt `#1E5EFF`, and rose `#FF3B8D`;
  Big Shoulders and Atkinson Hyperlegible Next, self-hosted; cobalt screens
  for what is read from the couch (TV room, phone), white desk pages for the
  gamemaster; shared tokens, fonts, and slot colours in `packages/theme`;
  "Couchside" is a working title (`PLATFORM_NAME`).
- D-54: gamemaster accounts are invite-only and required to host (sign-in with
  GitHub per D-58, single-use invitation links, accounts in Cloudflare D1).
  Players still have no accounts. This amends D-12 and D-25 for the gamemaster
  role only.
- D-67: cutover done (issue #110): `server/`, the Godot files in `game/`,
  `controller-android/`, and their CI jobs are removed; protocol v1 is gone and
  `protocol.md` is the v2 contract; the docs describe the hosted platform. The
  hosted game has no purchased art yet (#129).
- D-68: the second game is Super Bash Folds (`games/super-bash-folds`, #109), a
  vendored open-source platform fighter (MIT, CC0 assets) for one or two players,
  with the first custom controller; its pad is interim (D-14). Keep local changes
  to `src/engine` small and listed in its `README.md`.
- D-69: the Super Bash Folds pad is landscape only, stick left and buttons
  right; custom controllers may name an `orientation` in the manifest.
- D-70: the third game is Army Rush (`games/army-rush`, #135): two armies run
  through mirrored random gates and fight; best of three, CPU for a single
  player, Left/Right layout pad (interim, D-14), Canvas 2D with code-drawn art.
- D-71: superseded or finished plans may be removed from `documentation/` once
  their valid content is in a current document; ADRs, decision-log rows, and
  sprint reviews always stay.
- D-72: room slots work like a list: between rounds the players behind a removed
  one move up (a second `welcome` tells the phone); a smaller game is refused only
  while more players are connected than it takes, and away players lose their
  place only when it has no room for them.
- D-73: the Super Bash Folds pad jumps by pushing the stick up; Attack, Special,
  Shield, and Grab form a gamepad diamond (right, bottom, left, top). Interim
  (D-14).
- D-74: a layout may name `stacked` zones in the manifest, whose controls go top
  to bottom; the Proszkowska Drift pad has Forward above Reverse. Interim (D-14).
- D-14 is still TBD: the controller input scheme must be chosen by playtesting
  on real phones. Do not hard-code a scheme as final.

Decisions are recorded in `documentation/05-architecture-decisions/decision-log.md`.
A `TBD` row blocks production implementation; only a timeboxed spike (D-18) may
explore it.

## Language

All project artifacts are in English (D-05): documentation, code, comments,
commit messages, issue and PR titles/descriptions, review comments, branch
names, and UI strings. Do not add non-English content to the repository.

## Documentation Is the Source of Truth

`documentation/` is the source of truth. Code implements what is documented there.

Read-first protocol before any task:

1. Read `documentation/README.md` (router) plus
   `documentation/00-meta/documentation-rules.md` and
   `documentation/00-meta/glossary.md`.
2. Read the module file(s) for the task from the router table. Most code tasks
   also need `06-development/architecture.md` and `06-development/protocol.md`.
3. Check `documentation/05-architecture-decisions/decision-log.md` for open
   `TBD` items.
4. Only then inspect code.

Update-after protocol: after every behavior or decision change, update the
relevant `documentation/` file(s), bump `Last updated`, and add a decision-log
entry when a decision changed. A change without a docs update is incomplete.

Truth hierarchy: `documentation/` (`Decided` / `Implemented`) > code > chat
discussion. If docs and code disagree, fix one of them with a dated update
instead of leaving them inconsistent.

## Documentation Site

- `documentation/` remains the source of truth; `documentation/README.md` is the
  router. The published site (<https://pszlbit.github.io/ProszkowskaDrift/>) is
  a read-only copy.
- The site is built from root `mkdocs.yml`; `site/` is generated output and must
  not be committed or edited.
- Run `mkdocs build --strict` after documentation changes. CI builds it on pull
  requests and deploys `main` to GitHub Pages.

## Collaboration Rules

Detailed process: `documentation/06-development/workflow.md`. Detailed testing:
`documentation/06-development/testing.md`. These rules are binding for agents.

### Issues and PRs

- Work from a GitHub issue. Link the PR with `Closes #<n>`.
- One PR does one thing. Include what changed, why, and how it was tested.
- Disclose AI assistance and state what the author verified.
- Use the PR template. Never describe planned behavior as implemented.
- Keep the board accurate and write blockers in the issue or PR, not only in
  chat.

### Commits

- English, imperative summary, conventional prefix:
  `<type>(<scope>): <summary>`.
- Types: `feat`, `fix`, `docs`, `test`, `chore`, `spike`.
- Scopes: `worker`, `host`, `game`, `controller`, `protocol`, `docs`, `ops`.
- Commit small and regularly: one logical change per commit, and commit each
  coherent step instead of batching days of work.
- Never bundle unrelated refactors, formatting, or generated files.
- Never commit secrets, tokens, personal data, generated builds, or local
  configuration. If a secret is committed, report it; do not rewrite shared
  history yourself.
- No direct commits to `main`. No force-push and no history rewrite on shared
  branches.
- Commit each coherent step on a task branch without waiting for a separate
  instruction. Pushing, merging, and opening a PR require an explicit request
  (D-29).
- Keep branches short-lived: days, not weeks.

### Way of Working

- Work in small vertical slices. Prefer a working end-to-end path over a broad
  unfinished layer. Demo on real devices (a phone and the gamemaster's laptop with a
  display) every week when the work touches the controller, game, or network.
- **Test-first for pure logic:** scoring, task assignment, session/slot logic,
  input validation, protocol parsing. Red → green → refactor.
- **Manual check first for UI, visual, and hardware behavior:** write the check
  in the issue or in `testing.md`, then implement and run it on the real device.
- No behavior change without an automated test or a documented manual check.
- Bug fix: add a regression test when practical.
- Spikes are exempt from test-first but must record what was measured and the
  conclusion (D-18).
- Stop and ask when blocked, when a `TBD` blocks the work, or when scope is
  ambiguous. Do not invent a decision or hard-code a `TBD`.
- Prefer the simplest solution that fits the documented design. No speculative
  abstraction, new dependency, or new runtime without a decision.
- Definition of Done: `documentation/06-development/workflow.md`. Do not mark an
  item done before docs, tests, review, CI, and applicable device checks are
  complete.

## Working Guidelines

- Inspect the repository before making changes and follow its existing structure
  and conventions.
- Do not introduce a new server language, game engine, transport, database,
  hosting platform, or major library. The platform stack (Cloudflare Workers +
  Durable Objects, TypeScript, Preact, Phaser, `qrcode-generator`) is fixed by
  D-49/D-50 and ADR-0006. Any other change requires a new dated decision/ADR.
- Do not introduce Rust, Next.js runtime code, a database, or a cloud service
  other than Cloudflare Workers + Durable Objects (D-50). The one exception is
  D-54: Cloudflare D1 for gamemaster accounts and invitations, and GitHub OAuth
  for gamemaster sign-in (D-58). The stack is TypeScript only. Storing game art
  (#129) needs its own decision first.
- Phone controller code (`apps/controller`) targets current mobile browsers
  (Android Chrome, iOS Safari).
- The room (Worker and Durable Object) is authoritative for session actions and
  input authenticity. The game is the trusted simulation/scoring module of its
  own room. Controllers never talk to the game directly.
- Sessions hold transient state only: slots, hashed player tokens, connection handles,
  game state, scores. Discard at room end. Do not store player accounts, photos,
  device IDs, or other personal data. The only exception is the
  gamemaster account (D-54): provider user ID and e-mail address in D1, nothing
  else. The ephemeral player name of D-65 is allowed in room state only.
- Keep authorization boundaries clear: slot assignment, kick, start/pause/reset/
  end, and input validity are enforced in the room. Never rely on controller UI
  visibility.
- Do not implement Post-MVP features (racing, drift, extra task types, a second host
  device) without a new decision. Keep the perimeter loop in the map, but do not
  build racing.
- Use a timeboxed spike (D-18) only to resolve a specific TBD; spike code is
  throwaway and is not merged as production.
- Add or update focused tests for behavior changes. Check the repository for its
  current test and build commands before running verification; report any checks
  that could not be run.
- Keep commits small, focused, and in English. Follow
  `documentation/06-development/workflow.md`.
- Do not add tooling before its trigger; follow
  `documentation/06-development/tooling-plan.md`.
- Preserve existing user changes and do not discard unrelated work.
- AI-assisted code is allowed. Do not merge code that was not reviewed,
  understood, and tested. Never paste secrets, tokens, or personal data into an
  external model.
- Do not describe planned features as implemented unless code supports them.
