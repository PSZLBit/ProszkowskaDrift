# Testing Strategy

Status: Draft
Last updated: 2026-12-20

The test-plan update is tracked in issue #17. The controller WebSocket client is
promoted after cleanup (D-35) and covered by host-JVM fake-server tests and a
controller CI job. Install/run on the real tablets and the latency measurements
remain tracked by #11 and #48.

## Goals

- Protect the game rules that affect fairness and fun: task assignment,
  parking detection, scoring, and round flow.
- Protect the session boundary: slots, input validation, reconnects, and host
  authority.
- Prove the system works on the real Android 4.4.2 tablets, target laptop, TV,
  router, and festival-like conditions.
- Keep tests cheap enough for a four-person team and free-tier CI.

## Test-First Practice

- **Pure logic:** write the test first for game rules, scoring, task
  assignment, session/slot logic, input validation, and protocol parsing.
  Red → green → refactor.
- **UI, visual, and hardware behavior:** write the manual check first in the
  issue or in this file, then implement and run it on the real hardware.
- **Bug fixes:** add a regression test first when practical; otherwise document
  the manual reproduction and fix verification.
- **Spikes:** exempt from test-first, but must record what was measured and the
  conclusion (D-18).
- **Coverage:** cover decisions, boundaries, and edge cases that can break a
  round or the festival stand. Do not chase a coverage percentage.
- **Determinism:** unit and contract tests must not depend on real time, a real
  network, or a real tablet. Use fakes and fixed clocks.
- **Speed:** keep the PR test suite fast enough to run on every pull request.

## Test Layers

| Layer | What | Where | When |
|-------|------|-------|------|
| Unit | Game rules, scoring, task assignment, session/slot logic, validation | `game/`, `server/` | Every PR |
| Contract | Protocol parsing, versioning, error codes | `server/` and a fake game/controller; protocol v2 in `packages/protocol` | Every PR |
| Integration | Go server + fake game + four fake controllers; reconnect; host commands | `server/` | Every PR or nightly |
| Android build | Kotlin app compiles and APK is produced | CI | Every PR |
| Hardware | Install, touch, Wi-Fi, latency, charging, kiosk, display, and network behavior | Real tablets, laptop, TV, and router | Sprint 0 and every controller, display, or network change |
| MFD acceptance | Four tablets, one parking task, score/results, reconnect, display, and latency | Real hardware | Before MFD sign-off and every MFD candidate |
| Manual game | Map readability, controls, scoring feel, fun | Real laptop + TV + 4 tablets | Every playable increment |
| Festival rehearsal | Full setup, queue, failure drills | Real venue-like setup | Before the event |

## Sprint 0 Spike Checks

Pass/fail gate for the M0 spikes that feed the MFD. Automated evidence may be
recorded before the hardware is available; every hardware row stays pending
until it is run on the target tablets, laptop, TV, and router.

| Spike | Check | Pass condition | Status |
|-------|-------|----------------|--------|
| S0-02 (#10) | Tablet inventory | All four tablets recorded; short Wi-Fi and charging check passed; fields the app does not use (camera, sensors, battery-health telemetry) recorded as not required | Pass 2026-11-10 (reported): static specs plus short connectivity/charging check; 30-minute stability, touch/readability, and latency remain in S0-06 (#14) and #49 |
| S0-03 (#11) | Kotlin controller | APK installs on all four tablets, sends input at 20–30 Hz, and reclaims its slot after reconnect | Merged in PR #63 (fake-server tests pass); real-tablet install/input/reconnect evidence pending (#48, #49) |
| S0-04 (#12) | Go server | Four fake controllers get slots; validation, heartbeat, and reconnect tests pass | Automated pass; real-controller path pending |
| S0-05 (#13) | Godot integration | Four controller inputs render as four independently moving cars | Headless pass on 2026-10-26; target-display run pending |
| S0-06 (#14) | Latency and Wi-Fi | p95 input-to-visible ≤100 ms, 20–30 Hz input, stable 30-minute Wi-Fi | Pending |
| S0-07 (#15) | Supervisor | Starts Godot, detects a crash, and restarts it into `Attract` | Implemented in PR #59 (merged); manual crash-recovery proof pending (#15) |
| S0-09 (#17) | Test plan and hardware checklist | This document covers the MFD and hardware checks, and the checklist has a dry run on the target hardware | Checklist added; hardware dry run pending |

Automated server and game evidence is in [Go Server Tests](#go-server-tests),
[Godot Tests](#godot-tests), and [Contract and Integration
Tests](#contract-and-integration-tests). Hardware evidence belongs in
[hardware-inventory.md](hardware-inventory.md) and the
[Hardware Sign-Off](#hardware-sign-off) table.

## Minimum Festival Demo (MFD) Test Plan

**Status: pending (2026-11-10).** The target laptop, TV, and router were not
available today. The tablets were available only for the S0-02 short
connectivity/charging check; every check below that depends on the full hardware
set is a manual check and must be run on the real hardware before MFD sign-off.
Do not mark a hardware check as passed from fake clients, the Godot editor, or a
non-target developer machine. Record the date, commit, hardware set, and observed
result when a check is run.

Scope is the committed MFD from [roadmap.md](roadmap.md): four tablets connect,
four cars move on the shared map, one parking task works, scores are visible,
reconnect works, and the setup/runbook draft is exercised. The under-15-minute
setup target and developer-free host operation are M3 checks (#50), not MFD
acceptance criteria. Five tasks, full precision/collision scoring, attract mode,
all-disconnected pause, and full restart recovery are MVP stretch items and are
not MFD acceptance criteria unless a later roadmap revision marks them as
committed.

### MFD Acceptance Matrix

| # | Area | Check | Pass condition | Status |
|---|------|-------|----------------|--------|
| 1 | Setup and connection | Cold start and connect four tablets to the configured server. | Four tablets auto-connect without QR or manual entry; slots P1–P4 are assigned with distinct colors and one controller per slot. | Pending |
| 2 | Display | Start the game on the target laptop and TV. | Full map is visible at 1920×1080 fullscreen with four labelled cars, the target highlight, scoreboard, and round timer. Text and targets are readable from the intended spectator distance. | Pending |
| 3 | Parking task | Each player receives and completes one parking task. | The target is exclusive among active players and highlighted in the player's color. Parking completes only when all four car corners are inside the target, speed is below the parked threshold, and both hold for 0.5 s. The score increases once. | Pending |
| 4 | Score and results | Complete a short MFD round. | Live score is visible; a clean park scores higher than a slow or sloppy park; collisions are counted; the results screen shows the winner and scores; the host can start the next round. | Pending |
| 5 | Reconnect | Disconnect one tablet during a round, then reconnect it. | That car stops, the other cars continue, the slot stays reserved, and the same tablet reclaims the same slot and color; the controller's input sequence restarts from its initial value. | Pending |
| 6 | Latency and frame rate | Measure input-to-visible response and display smoothness during play. | Display holds the 60 FPS target without visible stutter or tearing; controller input runs at 20–30 Hz; measured input-to-visible latency p95 is at most 100 ms (p50 is recorded for context; the p95 convention is defined below). | Pending |
| 7 | Setup, reset, and privacy | Run the draft MFD setup and reset between two groups. | Record setup time and any developer intervention; the runbook draft is exercised. No names, accounts, photos, personal data, or previous-group scores remain. | Pending |

The under-15-minute setup target, developer-free host operation, all-disconnected
pause, and game/server restart recovery are M3 or stretch checks, not MFD
sign-off. The recovery checks are exercised in [Festival
Rehearsal](#festival-rehearsal).

### Reconnect Acceptance Check

Run with all four tablets on the target router and the game in `Playing`.

| # | Step | Pass condition |
|---|------|----------------|
| 1 | Turn off Wi-Fi on one tablet for at least 5 s, then turn it back on. | Only that car stops; the server keeps the slot reserved; the tablet reconnects with its device token and resumes in the same slot and color. |
| 2 | Force-stop the controller app on one tablet and reopen it. | The app auto-connects to the configured server and reclaims the same slot without QR or manual entry. |
| 3 | Reconnect a tablet while the game is in `Ready` or `Attract`. | The slot is reclaimed without starting a duplicate player or car. |

Record the reconnect time for each case. A reconnect that needs a developer
action, a manual address entry, or a server restart fails the MFD check.

An input-sequence restart means the controller starts its per-connection input
counter from the initial value after reconnect; it is not a game reset, round
reset, or respawn. The all-disconnected pause and restart recovery are M2
stretch/M3 checks in [Festival Rehearsal](#festival-rehearsal), not MFD
acceptance criteria.

### Latency Acceptance Check

Measure on the target tablet, router, laptop, and display, not in the editor.

**Measurement convention:** D-23 sets the ≤100 ms target without a percentile.
This plan uses p95 as the pass metric and records p50 for context; choosing p95
does not change D-23.

1. Use a slow-motion phone camera or high-speed capture that shows the tablet
   control and the TV in the same frame.
2. Capture at least 10 input events per tablet across a playable round.
3. Record the time from the visible touch or movement on the tablet to the first
   visible car response on the display.
4. Report p50 and p95, the capture method and frame rate, the tablet label, the
   display, the router, and the commit.
5. Pass when p95 is at most 100 ms and the input rate stays in the 20–30 Hz
   target. Note any stutter, tearing, or dropped input separately.

If the available camera cannot resolve the target frame rate, record that
limitation and treat the result as inconclusive, not as a pass.

### Display Acceptance Check

Run the four-car fullscreen check in
[Four-car fullscreen display](#four-car-fullscreen-display) and add the MFD
parking and score content. The MFD display check passes only when:

- the whole map, all active cars, and the target spot are visible at once;
- player labels, colors, targets, score, and timer are readable from the
  spectator distance;
- the target highlight is unambiguous and matches the assigned spot label;
- no debug overlays, cursor, or window chrome are visible;
- the display holds the target frame rate without tearing or visible stutter.

Record the display model, resolution, picture mode, and observations. Do not
mark the display criteria as passed until this check has run on the target
laptop and TV.

### Parking-Task Acceptance Check

Run on the target hardware with at least one real tablet, then repeat with four.

| # | Step | Pass condition |
|---|------|----------------|
| 1 | Start a round and read the target on the display. | The display highlights the assigned target in the player's color with its spot label; the target is not assigned to another active player. Controller task display is MVP (#48), not MFD acceptance. |
| 2 | Park clearly inside the target, centered and aligned, below the parked speed. | The task completes after 0.5 s, the score increases once, and a `Perfect`/`Great` result is plausible for the measured precision. |
| 3 | Park off-center or at an angle inside the target. | The task completes with a lower precision score than the centered park. |
| 4 | Hit a static obstacle during a task, then park. | The collision is counted and the task score is reduced by the documented penalty, capped at 30 points. |
| 5 | Stop with a corner outside the target, or roll through it above the parked speed. | The task does not complete. |
| 6 | Leave the car parked but not fully inside for the task window. | The task is not awarded; the documented auto-skip behavior applies when it is implemented. |

A task completion that needs a restart, double-counts, awards the wrong player,
or assigns the same target to two active players fails the MFD check.

## Hosted Platform Package Tests

Protocol version 2 (D-52, D-55) is implemented test-first in
`packages/protocol`. Run from the repository root:

```sh
npm ci
npm run typecheck
npm test
```

Vitest suites in `packages/protocol/tests`:

- `envelope.test.ts`: frame size in UTF-8 bytes, malformed JSON, non-object
  frames, fatal version mismatch, type, `data` and `seq` checks, unknown
  fields, encode round trip.
- `messages.test.ts`: every message type of the four directions, required and
  malformed fields, `auth_failed` for bad tokens, `not_authorized` for unknown
  host commands, `kick` without a slot, unknown types dropped, custom payload
  limit, controller input sequence in the envelope.
- `input.test.ts`: axis range and finiteness, button types, undeclared keys.
- `feedback.test.ts` (D-63): layout feedback status and vibration limits,
  invalid fields ignored, builder round trip.
- `manifest.test.ts`: the Proszkowska Drift example manifest, every control
  type, invalid ids, versions, names, player counts, controls, custom entries,
  and input schemas; layout-to-input-key mapping.
- `roomCode.test.ts`: code alphabet and length, generator with an injected
  random source.

Room logic (D-56) is in `packages/room-core`. Its Vitest suites port the Go
tests in `server/internal/session` and `server/internal/validation`; each case
names the Go test it ports:

- `limits.test.ts`: `Sequence` and `RateLimiter`.
- `slots.test.ts`: slot order, labels and colors, `maxPlayers` from the
  manifest, duplicate token, reconnect, leave, kick and blocked token, end.
- `host.test.ts`: host resume and auth, the host-command transition table,
  `minPlayers` for start, host phase (a reported `ready` or `attract` without
  a round id clears the round, D-63), `select_game`, feedback routing, no
  tokens in outbound messages.
- `input.test.ts`: phase gating, schema and sequence checks, rate limit per
  slot, reconnect keeps the rate window, abuse thresholds (10 invalid,
  20 rate-limited), custom payloads.
- `timers.test.ts`: all-disconnected pause, host grace, empty and idle room,
  snapshot JSON round trip, dirty flag.

Dropped Go cases: `TestTickTimesOutIdleControllers` (no idle timeout in v2,
D-56), `TestHelloRejectsInvalidToken` (token format is checked in
`packages/protocol`), and `TestSequenceFirstValueCanBeNegative` (v2 rejects a
negative `seq`).

The Cloudflare Worker and the Room Durable Object (D-57) are tested in
`apps/worker/test` inside workerd (`@cloudflare/vitest-plugin`, local D1 with
the migrations applied, local rate limiter):

- `session.test.ts`: cookie parsing; valid, missing, unknown, expired session;
  session of a deleted account.
- `api.test.ts`: game catalog validation; `POST /api/rooms` without or with an
  expired session (401), success shape, no raw host token in storage, bad body
  (400), unknown game (404), rate limit (429 on the 11th request), code
  collision retry, method check.
- `sockets.test.ts`: host socket without a session (401), upgrade and code
  checks, host resume, join, start, input forwarding and schema rejection,
  `ping`/`pong` auto-response, wrong host token, kick and blocked token,
  malformed-frame counting, disconnect and reconnect, unknown room closed
  with `4000 room_not_found` over an open socket (D-60).
- `lifecycle.test.ts`: alarm at the room's next deadline, room end from the
  alarm after an eviction (no storage or alarm left), host `end` (players told,
  sockets closed, storage empty, a later socket closed with
  `room_not_found`), restore of the room and its hibernated sockets after
  eviction.
- `github.test.ts` (D-58, fake GitHub): PKCE challenge (RFC 7636 example),
  authorize URL parameters, code exchange success and errors, identity with the
  primary verified e-mail, unverified or missing e-mail, provider failure,
  token revocation request and failure (D-59).
- `accounts.test.ts`: invitation validity; one account per invitation; second,
  expired, and missing invitation refused; concurrent redemption gives one
  account; existing account signs in and uses up the invitation it came with
  (D-59); session
  creation, expiry, pruning, and deletion; account deletion removes sessions
  and keeps the invitation row.
- `auth.test.ts`: sign-in redirect and OAuth cookie flags; invitation links
  (usable, unknown, expired, used, malformed); callback creating an account
  that can then create a room; second user on a used link, user without an
  invitation (no row written), returning user, state mismatch, missing cookie,
  denied consent, unverified e-mail, GitHub down; invitation used up by an
  existing gamemaster, previous session ended on a new sign-in, token revoked
  after success and after refusal, sign-in despite a failed revocation, `GET`
  only on sign-in routes (D-59); `/api/me` without a session.
- `ratelimit.test.ts` (D-59): `429` on the 61st request a minute from one
  `CF-Connecting-IP`, shared across the limited routes and separate per
  address; player sockets and static assets not limited.
- `account.test.ts`: logout, own-account deletion, cross-origin refusal on room
  creation, logout, deletion, and the host socket (a same-origin host socket
  to an unknown room is closed with `room_not_found`); D1 holds only `accounts`,
  `invitations`, and `sessions`.
- `adminSql.test.ts`: SQL built by the admin scripts (validated values, quoted
  e-mail, control characters refused; the dev host session SQL removes earlier
  dev host sessions first).

- `controllerPage.test.ts` (D-60): every `/j/<code>` maps to the controller
  build, `GET`/`HEAD` only, and the built page is served with
  `Cache-Control: no-cache` and the shell hardening headers of D-64
  (skipped when the controller is not built; CI builds the front ends before
  the tests so it runs there).
- `hostPage.test.ts` (D-61): `/` maps to the host build, `GET`/`HEAD` only,
  and the built page is served with `Cache-Control: no-cache` and the shell
  hardening headers of D-64 (skipped when the host page is not built). The
  same headers on the direct `/host/` and `/play/` paths come from
  `public/_headers`; checked with `curl -I` on `wrangler dev` (D-64).

The SDK (`packages/sdk/tests`, plain Vitest with a fake socket and fake
timers, D-60):

- `backoff.test.ts`: 0.5 s doubling to the 8 s cap, ±20 % jitter, reset.
- `controllerConnection.test.ts`: socket URL; join on open; welcome, phase,
  game change, feedback, and error events; `seq` from 1 per connection;
  capped backoff reset by a welcome; unreachable after three never-opened
  sockets; stop on each fatal code and on room end; retry on `token_in_use`
  and `room_full`; ping every 25 s with the 10 s pong watchdog; clean leave;
  custom payloads.
- `hostConnection.test.ts` (D-61): socket URL; `resume` on every open;
  connected only after `room_state`, reported once; player, input, custom,
  command echo, and denial events; host messages refused until connected;
  backoff reset after a room state; retry on `token_in_use`; stop on
  `auth_failed`, `room_not_found`, `protocol_mismatch`, and room end; ping
  watchdog; dispose without reconnecting. The controller connection tests
  cover the shared `ReconnectingSocket`.
- `inputScheduler.test.ts`: nothing outside `playing`; current state on
  entering `playing`; 30 Hz cap with one trailing send; unchanged updates
  ignored; 4 Hz keepalive restarted after each change; held state resent on
  resume; reset to a new neutral state.

The shared theme (`packages/theme/tests`, D-66):

- `slotColors.test.ts`: one fill per protocol slot colour, all different;
  label text on each fill at a contrast of at least 4.5:1; each fill set off
  from white; an unknown colour falls back to ink.

The controller shell (`apps/controller/tests`, happy-dom, D-60):

- `geometry.test.ts`: rounding, axis and slider ranges, joystick direction,
  clamp, and dead zone, dpad directions and diagonals.
- `inputState.test.ts`: neutral state covers the derived schema; mapped values
  pass `validateInput`; the Proszkowska Drift manifest as given.
- `layout.test.tsx`: zones in manifest order; two fingers on two buttons; a
  button held until its last finger lifts; joystick follows its own pointer
  and springs back; dpad diagonal; axis springs back, slider holds; a lost
  pointer capture releases a button and frees a drag control; page blur or
  hiding releases every held control but keeps the slider.
- `shell.test.ts`: room code from the path; player token created once,
  replaced when malformed, and available with blocked storage; custom
  controller loading.
- `controlLabel.test.ts` (D-66): control ids as sentence-case button labels.
- `app.test.tsx`: invalid link; the room code shown as tiles before joining;
  Join room (fullscreen, wake lock, `join`
  frame); player label and orientation lock; input only while `playing` and
  round-start vibration; layout feedback status line and vibration, invalid
  fields ignored, status cleared on a game change and kept across a rejoin,
  a status right after `welcome` kept (D-63); swap to a custom controller and back on
  `game_changed` (orientation unlocked for the custom pad); missing custom
  controller; kicked screen; room-full notice; `token_in_use` notice that
  does not blame another tab.

The host page (`apps/host/tests`, happy-dom, D-61):

- `room.test.ts`: the room view from `room_state`, joins, leaves, kicks,
  command echoes, and reported phases (reserved slots taken from `room_state`,
  also on a fresh load, D-62; `ready` or `attract` without a round id clears
  the round, D-63); which commands each phase allows.
- `hostSdk.test.ts` (D-63): the screen module reads the room phase live.
- `gameSummary.test.ts` (D-66): the create-room page's phone summary
  (orientation, controls by type, zone counts) for layout and custom
  controllers; player ranges; the phase line the TV shows.
- `roomStore.test.ts`: the room kept in `sessionStorage` for a reload; broken
  entries ignored.
- `catalog.test.ts`: manifests validated and sorted, every game in `games/`
  present; the test screen for a game without `screen`; the screen module's
  default export; the test screen when the chunk fails or is not a module.
- `app.test.tsx`: signed out shows only the sign-in link and resumes no room;
  unreachable server with retry; e-mail, sign out, account deletion only after
  confirmation; room creation with `resume` on the new
  socket, rate-limit notice, expired session back to the gate; QR code, room
  code, and slots; fullscreen toggle in the room; the lobby layout between
  rounds and the round layout during one, with the same game screen element
  (D-66); sign out from the room without ending it; screen load errors outside
  the stage the lobby covers; open seats keep their label for screen readers;
  Remove for a reserved slot of a disconnected player after a
  reload; an unreachable room with a lost session back to the sign-in gate,
  room kept; Leave room for an unreachable room; join and kick; start with the test screen's `phase` report
  and input shown; denied command notice; end only after confirmation, back to
  the lobby; a room the server no longer knows is dropped; game switch; QR
  path.

End-to-end (`e2e/`, Playwright 1.66.0, D-61): `npm run build`, then
`npm run test:e2e` at the root. Playwright starts `wrangler dev` on port 8799
with its own local state in `e2e/.wrangler/` (migrations applied first), and
its global setup writes a dev gamemaster session into that D1 and its cookie
into a storage state, so no GitHub sign-in is needed. `host.e2e.ts`:

- A signed-out visit to `/` shows only the sign-in link, and room creation is
  `401`.
- A signed-in host opens `/?roundSeconds=5` and creates a room (code and QR
  code shown); the Proszkowska Drift screen module loads behind the lobby
  (canvas, four cars, no test screen); two phone contexts (Pixel 7, landscape) join; the host
  lists P1 and P2 as connected; Start, pressed with Space on the focused
  button (the game screen must not capture the key), shows the game screen
  and makes the phones show the round and
  each phone its spot (`Park in …`); holding Forward on phone 1 moves car 1;
  the round expires into Results on the host, `Round over` and a rank
  (`1st · … pts`) on each phone; a second round starts from the results;
  Remove shows the removed screen on phone 2; a host reload resumes the room
  with P1 connected and puts the lost round back to Ready, which reaches the
  phone and clears its status (D-63); the game switcher is usable between
  rounds; End shows the end on the phone and returns the host to the lobby.
  The full-round test has a 90 s timeout, because CI renders WebGL in
  software.

Not covered yet: real Cloudflare deployment, quota, and latency (H7); sign-in
against the real GitHub (manual check M-H3-SIGNIN below); real phones (manual
check M-H4-PHONES below); parking a car end to end (manual check M-H6-DRIVE
below; the unit tests park a car in `DriftSession`); `game_changed` swapping
the pad end to end (needs a second game, H8).

| ID | Check | Expected |
|----|-------|----------|
| M-H3-SIGNIN | With the development OAuth app in `apps/worker/.dev.vars`, local migrations applied, and `wrangler dev` running: issue an invitation with `npm run invite -w @pd/worker -- --local --origin http://localhost:8787`, open it, sign in with GitHub, open `/api/me`, create a room from the browser console, log out, open the invitation again | Sign-in lands on `/`; `/api/me` shows the e-mail; room creation returns `201`; after logout `/api/me` is `401`; the used invitation shows the `410` page |
| M-H4-PHONES | Run `npm run build`, then `npx -w @pd/worker wrangler dev --ip 0.0.0.0 --local-protocol https` and `node apps/worker/scripts/dev-host.ts` (local migrations applied). On an Android phone (Chrome) and an iPhone (Safari) on the same Wi-Fi, open the printed LAN join link and accept the self-signed certificate; tap to join, then in the dev host: `start`, press several buttons at once, turn on airplane mode for 10 s and off, `pause`/`resume`, hold a button and pull down the notification shade, `kick <slot>`, reload the page, then open the join link with one letter of the code changed | Each phone gets its own slot and color; the dev host logs every press and release, including two buttons held together; the screen stays on; Android goes fullscreen in landscape, iOS shows the rotate hint in portrait; after airplane mode the phone reconnects to the same slot; a press held through pause is sent again on resume; the held button is released when the shade opens; kick shows the removed screen, and a reload is refused; the changed code shows that the room does not exist and stops retrying |

| M-H7-DEPLOY | After the first Workers Builds deploy of `main` (settings in `gamemaster-accounts.md`, Deploy): `curl -I` the site root, a join link, `/host/`, and `/play/`; issue an invitation with `npm run invite -w @pd/worker -- --origin https://proszkowskadrift.<account>.workers.dev`, sign in on the TV laptop, create a Proszkowska Drift room, scan the QR code with four real phones (Android Chrome and iOS Safari), play a full round, and measure input-to-visible latency (slow-motion video of a button press and the TV, at least 20 presses per phone); after one hour of play read Durable Object requests and Worker requests in the Cloudflare dashboard | The build and deploy succeed with no preview build; every shell path carries the D-64 headers; sign-in lands on the lobby; all four phones join from the QR code and drive; p50 and p95 latency and requests per hour are recorded here with date, phones, and commit; p95 above 100 ms (D-23) or a quota estimate below one festival day needs a new decision (Workers Paid or WebRTC) |
| M-H6-DRIVE | With local migrations applied, `npm run build`, `npx -w @pd/worker wrangler dev --ip 0.0.0.0 --local-protocol https`, and a signed-in host page on the laptop (M-H5-HOST): create a Proszkowska Drift room, press F12 with nobody joined, then join one real phone (LAN link as in M-H4-PHONES), press F12 again, start, drive into the assigned spot, hit a wall, let a second round expire, and watch the frame rate (browser performance overlay) | The F12 debug round runs with the arrow keys and stops when the phone joins; F12 is refused while the phone is connected; the phone shows `Park in <spot>`, buzzes on the wall hit, shows `Parked! +<points>` with a longer buzz, and its rank at the results; the TV shows the scoreboard and results; 60 FPS on the laptop. Record date, browser, and commit; real-phone latency is measured in H7 |
| M-H8-LOOK | With `npm run build` and `npx -w @pd/worker wrangler dev` (local migrations applied, signed in as in M-H5-HOST): open the sign-in, create-room, and room pages at 1280 and 390 px wide; tab through each page; turn on reduced motion in the OS and join a player; put the room page fullscreen on the TV and read it from the couch (about 3 m); open the join link on a real phone in portrait and landscape and play a round (D-66) | Nothing overflows or overlaps at either width; every control shows a visible focus ring (white on cobalt, cobalt on white); with reduced motion a joining seat appears without the reveal; from the couch the room code tiles, the QR code, and seat labels are readable; on the phone the code tiles match the TV, Join room is reachable with a thumb, and pressed controls turn rose. Record date, TV, phones, and commit |
| M-H5-HOST | With the development OAuth app in `apps/worker/.dev.vars`, local migrations applied, `npm run build`, and `npx -w @pd/worker wrangler dev` (Chrome or Firefox): open `http://localhost:8787/` signed out, sign in with GitHub, create a room on the laptop connected to the TV, press Fullscreen, open the join link in two phone-sized browser windows, start, reload the host page during the round, End, create a second room, press Sign out in it, and sign in again | Signed out shows only the sign-in button; after sign-in the lobby shows the e-mail; the room code and QR code are readable from across the room in fullscreen; the reload resumes the same room and both players keep their slots; End returns the host to the create-room page; Sign out in the room returns to the sign-in page. Scanning the QR code with real phones is part of the H7 check on `*.workers.dev`, because the join link of a local host page points at `localhost` |

CI: `.github/workflows/platform.yml` (type check, build, unit tests, and the
end-to-end test).

## Go Server Tests

The Sprint 0 server slice (S0-04) lives in `server/` and is covered by
table-driven unit tests and `httptest` integration tests with fake controllers
and a fake game. Packages:

- `internal/validation`: finite and range-checked input, strict sequence,
  sliding-window rate limit, per-connection limiter state.
- `internal/protocol`: envelope parsing and version rejection, payload decoding,
  encoding, unknown fields, phase values.
- `internal/session`: slot assignment, invalid and duplicate tokens, kicked
  token blocklist, reconnect, leave, kick, host-command transitions and
  rejections (no players, phase guards), hard session end, input gating,
  per-slot rate limit, sequence reset on reconnect, idle-timeout and
  all-disconnected-pause timers with an injectable clock.
- `internal/gameserver`: four controllers, input forwarding, reconnect,
  heartbeat timeout, ping/pong, leave, invalid/rate closure, frozen-controller
  timeout, protocol mismatch, malformed messages, controller host-command
  rejection, kick with blocked token, host `end` with graceful controller
  close, `host_denied`, all-disconnected pause, game drop notification,
  game heartbeat timeout, game auth, game-driven phase, loopback checks,
  token truncation, `/healthz`, writer-goroutine shutdown, welcome ordering
  against phase broadcasts, timeout close after reconnect or leave, heartbeat
  expiry targeting the captured game connection, replacement-game readiness,
  stale-game message rejection, game-ready gating of `host_request`, ordered
  player notifications during game registration, kick identity, and atomic
  controller-slot access, and game `task_result`/`round_result` forwarding with slot, winnerSlot, and duplicate-slot rejection.

Commands, from `server/`:

```sh
gofmt -l .          # must print nothing
go vet ./...
go test -race ./...
```

CI runs the same commands on pull requests touching `server/`
(`.github/workflows/server.yml`) and `mkdocs build --strict` on documentation
pull requests (`.github/workflows/docs.yml`).

Integration tests use `httptest` and fake WebSocket clients; they do not need a
real game, tablet, or external network. The manual four-client check and the
heartbeat check are documented in `server/README.md` and summarized in
[Manual Server Checks](#manual-server-checks).

## Godot Tests

This is the current suite for the Godot client. Per D-43 (Decided), it is
replaced at cutover by the Vitest plan in the Planned Game Tests section below.

The game scaffold uses a small headless GDScript runner
(`game/tests/run_tests.gd`) with no addon dependency. It covers:

- Protocol envelope parsing, version rejection, payload validation, and fatal
  error classification.
- `game_hello` and `config` validation, including rejected ranges.
- Slot-keyed input mapping, per-slot timeouts, sequence reset, and clearing one
  slot without affecting the others.
- Car throttle, brake/reverse, coast, and steering math.
- Car input-source wiring, including passing the car's own slot.
- Main-scene structure: four cars, slots 1–4, collision layers, floating motion.
- Parking-lot TileSet: eight 48×48 atlas sources, one physics layer, expected
  ground/kerb/bay tiles, and committed placeholder texture paths.
- Demo map: the 40×22 layout, boundary collision, border/interior/bay cells,
  and four spawn plus four bay markers.
- Runtime art swap: a missing purchased folder leaves the committed
  placeholders in place.
- Round clock: phase transitions, pause/resume, expiry, custom length, and
  ignored invalid ticks.
- Score model: MFD formula with the worked examples, boundaries, ties
  (completed first, then score, fewer collisions, faster completion, lower
  slot), live collision counts for unfinished slots, idempotent completion,
  NaN/Inf rejection, slot validation, and clamping.
- HUD scene: timer formatting, score rendering, malformed-row tolerance,
  automatic results on expiry, and hiding stale results when a new round
  starts.
- Round lifecycle: tree-attached start, park, early finish, reset, restart,
  expiry, disconnect, invalid start rejection, scriptless-Hud tolerance, and
  the F12 serverless debug round.
- Project settings: main scene, 1920×1080 viewport, and fullscreen mode.
- Local quit key: `Q` requests quit, while key repeat, key release, other keys,
  and mouse events do not.

Commands, from the repository root:

```sh
godot --headless --path game --import
godot --headless --path game --script res://tests/run_tests.gd
```

CI runs the same commands on pull requests touching `game/`
(`.github/workflows/game.yml`).

Time/precision scoring, exclusive task assignment, parking detection, round
transitions, and tie-breakers are covered by headless tests (`#46`, `#47`).
Still future: auto-skip (MVP), a physics-level map/target test, and the final
art pass.

## Contract and Integration Tests

Automated in S0-04:

- A fake game client connects to the Go server, receives `game_hello` and
  `config`, sends `game_ready`, and exchanges `host_command`/`phase` messages.
- Four fake controllers connect, receive slots, send input, and verify that the
  server forwards only validated input.
- Reconnect test: drop one controller, reconnect with the same token, verify the
  same slot and resumed input.
- Host test: a controller cannot start/pause/reset; the server rejects it.
- Host `end` ordering: an in-flight `hello` either registers before `end` and
  is closed with `session_ended`, or is rejected after it; the controller
  cannot join an ended session and the game sees `player_joined` before
  `host_command` `end`.
- Timer/phase ordering: a game `phase` message cannot overwrite the
  all-disconnected paused broadcast.
- Abuse tests: invalid input and rate violations close the connection after the
  configured threshold; a protocol version mismatch closes it immediately.

The latency measurement procedure is defined in
[Latency Acceptance Check](#latency-acceptance-check); it remains pending until
the target hardware is available. Still future: an automated latency test, late
join, game supervision, and the target-display/TV run.

## Manual Server Checks

These checks use the S0-04 fake clients. Details and expected output are in
`server/README.md`.

1. Start the server with a known token:
   `go run ./cmd/server -game-token dev-token -log-level debug` from `server/`.
2. Controllers must exist before the round starts: `start` is denied with
   `host_denied` `no_players` otherwise. Start
   `go run ./cmd/fakecontroller -clients 4 -duration 15s -invalid-after 3s -drop-after 5s`
   first, then `go run ./cmd/fakegame -token dev-token -auto-start`. The fake
   game should receive `game_hello`, reply with `game_ready`, accept the
   delayed `start`, and report `player_joined` as controllers connect.
3. Expect four `welcome` messages with slots 1–4, labels `P1`–`P4`, and the four
   colors; one `invalid_input` error per controller; player 1 drops and
   reconnects into the same slot with a reset sequence.
4. Send `leave` from the fake controllers and confirm the slots stay reserved.
5. Run `go run ./cmd/fakecontroller -clients 1 -duration 12s -silent-after 2s`
   while the game is in `playing`. The server must close the controller after
   about 6 s with `heartbeat_timeout`.
6. Close the fake game with `quit` while controllers are connected. Every
   controller must receive `game_unavailable` and a `phase` back to `attract`;
   a restarted fake game reclaims the connection with the same token.
7. A controller that stops responding (frozen tablet process) is covered by an
   automated regression test (`TestFrozenControllersDoNotStallTickLoop`): the
   server tears the connection down after a bounded wait and the tick loop
   keeps enforcing timers. A manual check with a suspended real tablet is part
   of the controller hardware checks (S0-02 and later).
8. `curl http://127.0.0.1:8080/healthz` must report `phase`, the number of
   connected controllers, and `gameReady`.
9. Use `go run ./cmd/fakegame` interactive commands to check `start`, `pause`,
   `resume`, `reset`, `end`, and `kick 2`; a kicked controller receives `error`
   `kicked`, the slot is freed, and the game receives `player_left` with reason
   `kicked`.
10. Run the server with `-log-level debug` and send input from a controller (or
    the fake controllers). Confirm one debug log line per validated input with
    `slot`, `seq`, `steer`, and `throttle`, no device token, and no log line for
    inputs dropped as out-of-phase, rate-limited, or stale.

10. Stdin EOF does not stop fakegame: `go run ./cmd/fakegame -token dev-token -duration 2s </dev/null`
    stays connected for the full duration and disconnects only when the duration
    expires. Auto-start retries: `go run ./cmd/fakegame -token dev-token -auto-start`
    sends up to 5 start attempts over ~5 s (documented in `server/README.md`).

11. Supervisor port propagation: start the server on a non-default port with
    `--game-binary`, e.g. `go run ./cmd/server --addr :8099 --game-binary <path>
    -game-token dev-token`, and confirm the supervised fakegame connects via
    `PD_GAME_URL` and reports `game_ready` instead of crash-looping.

Record the date, commit, commands, and observed result for these checks. A real
Android controller and the target TV run were not available on 2026-11-04; those
hardware checks remain pending in [Hardware Checklist (Manual, Pending)](#hardware-checklist-manual-pending).

## Android Controller Build Checks

The controller is in `controller-android/`. It is a minimal API 19 app with no
Compose and no AndroidX (D-20, ADR-0002).

Commands:

```sh
cd controller-android
./gradlew :app:testDebugUnitTest
./gradlew :app:assembleDebug        # APK under app/build/outputs/apk/debug/
./gradlew :app:lintDebug
```

The controller client (issue #11, promoted by D-35) has host-JVM tests under
`app/src/test/java/pszlbit/drift/{net,protocol,input}/`:

- `ControllerClientTest` uses OkHttp MockWebServer as a fake Go server and a
  manual scheduler/clock. It checks the `/ws/controller` endpoint, `hello` with
  the device token and app version, input only while `playing` with increasing
  sequence numbers, reconnect with the same token and sequence reset,
  `session_full` and duplicate-token `token_in_use` retries, fatal
  `auth_failed`/`kicked`/`protocol_mismatch` handling, `game_unavailable`
  staying connected and gated by `attract`, pong-watchdog reconnect, malformed
  frame tolerance, stop/leave/restart, and base-address expansion including a
  bare host.
- `ProtocolTest` covers the version 1 encoder/parser, unknown fields and
  messages, malformed JSON, and a wrong protocol version.
- `BackoffTest` covers the reconnect delay: base, doubling, cap, and custom
  values.
- `InputTrackerTest` covers the temporary touch mapping: neutral state,
  opposite zones cancelling, two pointers, release, and clear.

MockWebServer owns a local ephemeral socket and plays the server side; timer
behavior is driven by `ManualScheduler`. The tests do not need the venue
network, a Go server, or a tablet.

Manual check, written down before implementing any controller change:

1. `app-debug.apk` installs on an API 19 tablet.
2. The app launches into landscape, shows the status text, and keeps the
   screen on.
3. No crash within one minute of idle.
4. With a reachable server, the status shows connected, `hello` assigns a slot,
   and the diagnostics line reports a send rate inside 20–30 Hz while
   `playing`.
5. Force a disconnect (stop the server or disable Wi-Fi), then restore it: the
   app reconnects with the same device token and reclaims the same slot.
6. Stop and immediately restart the server while the app is connected: a
   duplicate-token `token_in_use` response retries with backoff and settles on
   the same slot without an app restart.

Status 2026-11-09: the plain-Views scaffold has the promoted WebSocket client —
OkHttp 3.12.x, `hello`/input/ping/reconnect, pong watchdog, and 34 host-JVM
tests. On this machine `:app:testDebugUnitTest` passes (34 tests),
`:app:assembleDebug` produces the debug APK, and `:app:lintDebug` passes. The
configured send rate is 25 Hz. Install/run on the real tablets, measured
latency, and the Kotlin-versus-Java recommendation for issue #11 are still
pending hardware validation.

## Hardware Checklist (Manual, Pending)

**Status: partial (2026-11-10).** The S0-02 short connectivity and charging check
ran on T1–T4 on 2026-11-10 and is recorded in
[hardware-inventory.md](hardware-inventory.md). The 30-minute Wi-Fi, reconnect,
touch, readability, latency, kiosk, laptop, TV, and router checks are still
pending; the target laptop, TV, and router were not available. Every check in
this section is a manual check; none may be marked passed from an emulator, fake
client, or a different machine. Record the date, commit, hardware label, and
observed result in this file or in [hardware-inventory.md](hardware-inventory.md).
The static tablet inventory is not test evidence.

### Tablets (T1–T4)

Run on all four actual tablets, not only one. The per-device record (model,
Android/API level, storage, battery health, and test results) is kept in
[hardware-inventory.md](hardware-inventory.md).

| Check | Pass condition | T1 | T2 | T3 | T4 |
|-------|----------------|----|----|----|----|
| Install APK | Installs and launches on API 19 | Pending | Pending | Pending | Pending |
| Boot behavior | App registers as the default home and starts after reboot | Pending | Pending | Pending | Pending |
| Touch | Buttons respond; multi-touch works; no stuck touches | Pending | Pending | Pending | Pending |
| Screen | Landscape, immersive, readable at arm's length | Pending | Pending | Pending | Pending |
| Keep awake | Screen stays on while charging for 30 minutes | Pending | Pending | Pending | Pending |
| Wi-Fi | Connects to the dedicated router; no drops in a 30-minute idle test | Short check pass; 30 min pending | Short check pass; 30 min pending | Short check pass; 30 min pending | Short check pass; 30 min pending |
| Reconnect | Wi-Fi off/on and app restart reclaim the same slot | Pending | Pending | Pending | Pending |
| Latency | p95 input-to-display ≤100 ms (D-23 convention); record p50/p95 | Pending | Pending | Pending | Pending |
| Charging | Tablet charges while the app is running and screen is on | Pass (short check, reported) | Pass (short check, reported) | Pass (short check, reported) | Pass (short check, reported) |
| Heat/battery | No shutdown or severe throttling in a 30-minute session | Pending | Pending | Pending | Pending |

### Laptop

| Check | Pass condition | Status |
|-------|----------------|--------|
| Hardware record | Model, CPU, RAM, GPU, OS, and free disk are recorded in the inventory or festival runbook | Pending |
| Clean start | Server and game start from a clean checkout with the documented commands | Pending |
| Display output | Fullscreen 1920×1080 on the target TV without unintended scaling | Pending |
| Frame rate | Holds the 60 FPS target with four cars and one parking task; note stutter or tearing | Pending |
| Power and sleep | Runs on power with sleep and screen blanking disabled for a 30-minute session | Pending |
| Firewall and ports | Local server and game ports work with the firewall configured; no internet required | Pending |
| Restart recovery | A killed game or server can be restarted and tablets reconnect (M3) | Pending |

### TV / Display

| Check | Pass condition | Status |
|-------|----------------|--------|
| Input and resolution | Correct HDMI input; native or 1920×1080 output; no overscan or cropping | Pending |
| Picture mode | Game/low-latency mode enabled if available; extra processing disabled | Pending |
| Readability | Cars, labels, targets, score, and timer are readable from the spectator distance | Pending |
| Motion | No visible tearing or stutter during a one-minute four-car run | Pending |
| Cables and power | Video cable and display power are stable when touched or moved slightly | Pending |

### Router / Local Network

| Check | Pass condition | Status |
|-------|----------------|--------|
| Dedicated network | Four tablets and the laptop connect to the dedicated 2.4 GHz network | Pending |
| Addresses | Server address and device addressing are documented without committing Wi-Fi passwords | Pending |
| Offline operation | A full MFD round works with the internet/WAN disconnected | Pending |
| Stability | Four tablets stay connected for a 30-minute idle test without drops | Pending |
| Reconnect | Wi-Fi off/on and app restart reclaim slots through the router | Pending |
| Isolation | Client/AP isolation and firewall rules do not block tablet-to-server traffic | Pending |
| Hotspot fallback | The documented fallback network can be started and used (M3) | Pending |

### Hardware Sign-Off

| Date | Hardware set | Commit | Result | Notes |
|------|--------------|--------|--------|-------|
| 2026-11-04 | None available | — | Pending | Checklist added; hardware checks not run. |
| 2026-11-10 | T1–T4 tablets | — | Partial: S0-02 short Wi-Fi and charging check passed (reported) | No commit recorded. 30-minute Wi-Fi, reconnect, touch, readability, latency, kiosk, laptop, TV, and router checks remain pending. |

Record each run instead of overwriting history. A check with no real-hardware
result stays `Pending`; do not use `Pass` for an assumption.

## Manual Game Tests

Run these after the [MFD Acceptance Matrix](#mfd-acceptance-matrix) when the
real hardware is available. The MFD matrix is the sign-off gate; this list adds
playability and edge-case observations.

- Four-player round: all players can see their target, park, and score.
- One/two/three-player rounds: empty slots do not break the round.
- Target readability from the intended spectator distance.
- Target assignment is exclusive and understandable.
- Parking feels fair: a clearly correct park scores; a sloppy park scores lower.
- Collisions are noticeable but not punishing enough to ruin the round.
- Results screen shows the winner and scores correctly.
- Attract mode is clear and the host can start.
- Pause, reset, kick, and end behave as documented.
- No car-to-car collision; overlapping cars remain visually distinguishable.
- A finished player's state is clear.

## Component Manual Checks

First checks for single scripts/scenes, outside a full round. Write the check
here (or in the issue) before running it, run it on the target laptop, and
record the result. A scratch scene or scratch input source is enough; do not
commit scratch edits with it.

### Game scaffold input path (`game/scripts/server_input.gd`)

Recorded: 2026-10-26. Result: pass for the automated and headless path; the
target-display/TV run is still pending in issue #13.

Scope: the game scaffold promoted from S0-05 (D-32). It verifies one game
WebSocket connection, the handshake, heartbeats, four slot-keyed cars,
per-slot input, timeout, and host start. It does not verify the Android
controller, TV readability, or measured latency.

Environment:

- Godot 4.7.2 stable.
- Server at `main` (`fbc1dc6`; PR #30 merged).
- Four `fakecontroller` clients; no Android tablet and no TV.
- `game/scenes/main.tscn`; no token is committed; `PD_GAME_TOKEN=dev-token`.

Procedure:

1. Start the server from `server/`:

   ```powershell
   go run ./cmd/server -game-token dev-token -log-level debug
   ```

2. In a second terminal, connect four fake controllers:

   ```powershell
   cd server
   go run ./cmd/fakecontroller -clients 4 -duration 15s
   ```

3. Set the token and run the project from Godot (F5), or run the headless
   smoke path:

   ```powershell
   $env:PD_GAME_TOKEN = "dev-token"
   godot --headless --path game --quit-after 600 -- --dev-auto-start
   ```

   `--dev-auto-start` is a development-only flag; the normal host path is
   `Enter` in the game window.

4. In the window path, press `Enter` when the four controllers have joined. The
   server must accept `host_request start` and forward input only after the
   phase becomes `playing`.

5. Check that each car moves independently and that stopping one fake
   controller or leaving its slot stops only that car. Restart the server and
   confirm the game reconnects and sends `game_ready` again.

6. For the auth-failure check, start the game with a wrong `PD_GAME_TOKEN` and
   confirm it logs the fatal error and does not keep reconnecting.

Observed:

- The headless runner passes 101 checks on 2026-10-26.
- Handshake: `game_hello` protocol 1, then `config` with a 180000 ms round,
  5 tasks, and 4 max players; `game_ready` was accepted.
- Four `player_joined` messages for slots 1–4 with labels `P1`–`P4` and colors
  red, blue, green, and yellow.
- `host_request start` produced `host_command start`; forwarded input arrived
  for all four slots independently (for example slot 1 `steer=0.600`,
  `throttle=0.600` and slot 3 `steer=0.150`, `throttle=0.600`).
- The main scene loads headless with four cars on slots 1–4, collision layer 2,
  mask 1, floating motion, and each car wired to the shared `ServerInput`.
- A temporary headless wrapper loaded `main.tscn` and ran it for 6 s with the
  four fake controllers. All four cars moved from their spawn points (for
  example slot 2 from `(350, 500)` to `(1021, 1020)`), so forwarded input reached
  the scene. The wrapper was deleted after the run.
- Wrong `PD_GAME_TOKEN`: the game logged `Fatal auth_failed` once and did not
  reconnect, so the close-reason path works even when the final error frame is
  not delivered.
- Not covered: visible movement, per-slot leave/kick on the real display, TV
  readability, FPS/tearing, latency, and the Android controller. Per-slot
  clearing and timeout are covered by the headless unit tests.

### Four-car fullscreen display

Run before claiming the S0-05 display criteria. Result: pending (issue #13).

Environment: target laptop and TV, fullscreen 1920×1080, four fake controllers.

| # | Step | Pass condition |
|---|------|----------------|
| 1 | Start the server, connect four fake controllers, and run the project. | The window is fullscreen 1920×1080; four cars labelled P1–P4 are visible with distinct colors. |
| 2 | Press `Enter` to start. | The server accepts the start; all four cars move independently. |
| 3 | Drive each car into the environment and into another car. | Environment collisions reduce speed; cars pass through/overlap each other without colliding; boundary walls keep cars on-screen. |
| 4 | Stop one fake controller without leaving, then reconnect it. | Only that car stops; the other cars continue; the reconnected car resumes in the same slot. |
| 5 | Press `P` and `R`. | Pause/resume and reset affect all cars and the server phase correctly. |
| 6 | Restart the server. | The game reconnects, sends `game_ready`, and does not duplicate cars. |
| 7 | Watch for at least one minute and record measurements. | 60 FPS target; note stutter, tearing, input-to-visible latency, and readability from the spectator distance. |
| 8 | Press `Q` while the game window is focused. | The game exits immediately; the server treats the game as unavailable and waits for a restart. |

Record the date, Godot version, server commit, FPS/tearing observations, and
pass/fail per step. Do not mark the display criteria as passed until this check
has been run on the target laptop/TV.

### Parking-lot TileSet and demo map (`game/tilesets/parking_lot.tres`)

Run when the placeholder sheets, the TileSet generator, the runtime art swap, or
the demo map changes. Environment: Godot editor on the target laptop; run once
with the purchased folder installed and once without it.

| # | Step | Pass condition |
|---|------|----------------|
| 1 | Open `game/scenes/map/parking_lot.tscn` and run it. | The 40×22 map fills the 1920 px width, is centred vertically (12 px top and bottom), and shows a kerb border, plain ground, and four parking bays at the top left. |
| 2 | With `game/assets/Large Parking Lot/` present, inspect the ground, kerb, and bays. | The scene uses the purchased art; no placeholder checker pattern remains. |
| 3 | Remove or rename the purchased folder, reimport, and run the scene. | The scene still loads and shows the placeholder sheets; no missing-resource errors. |
| 4 | Check the `Environment` body, `Spawns`, and `Bays` nodes in the 2D view. | The `Environment` body has four collision shapes and uses layer 1/mask 2; four spawn markers sit in the lower half; `Bay1`–`Bay4` are centred in the four bays. |
| 5 | Change a placeholder, then run `godot --headless --path game --import` followed by `godot --headless --path game --script res://tools/build_parking_lot_tileset.gd`. | The generator exits 0, updates `game/tilesets/parking_lot.tres`, and the headless tests still pass. |
| 6 | Run `git status --short --ignored` and inspect the staged file list. | Only placeholders and generated resources are staged; no file under `game/assets/Large Parking Lot/` is tracked. |

Record: date, Godot version, pass/fail per step. The placeholder render is the
CI/fresh-clone baseline; the purchased render is the local target look.

### HUD and results overlay (`game/scenes/ui/hud.tscn`)

Run when the HUD scene, its script, the round lifecycle, or scoring changes.
Environment: Godot editor on the target laptop (and the target TV for readability).

| # | Step | Pass condition |
|---|------|----------------|
| 1 | Connect fake controllers, run the game, press `Enter`. No auto-start: before the host starts, the timer shows full time and results stay hidden. | The timer counts down from 03:00, the scoreboard lists connected slots at 0, and the state line reads `Drive to your spot`. |
| 2 | Let the timer expire without parking. | The timer shows 00:00, the results panel appears automatically with `Winner: none`, and the cars coast to a stop (no input accepted after the round). |
| 3 | Start a new round, park each car, then let one round expire and finish another early by parking every connected car. | Each park flashes `P1 parked!` and updates the score live; the results panel lists ranked rows with score, state, hits, and time plus the winner and the next-round prompt. |
| 4 | Inspect from the spectator distance on the target TV. | Timer, scores, state line, results, and target beacons are readable; the beacon color matches the assigned spot label. |

Record: date, Godot version, pass/fail per step. Scoring follows the MFD
baseline (D-38); the MVP restores five tasks and the finish bonus later.

### Car movement (`game/scripts/car.gd`)

Run when the car script, its input handling, or its tuning changes.
Environment: Godot editor on the target laptop.

The car reads `(steer, throttle)` from its assigned `input_source` through
`get_input(slot)`. With no source assigned, it returns neutral input and coasts.

| # | Step | Pass condition |
|---|------|----------------|
| 1 | Open `game/scenes/sprites/car.tscn` (CharacterBody2D + Sprite2D + collision shape) and add a `StaticBody2D` wall on collision layer 1. Leave `Input Source` empty and run the scene. | Car does not move. |
| 2 | Create a scratch `Node` with the script below and assign it to `Car.input_source`. Run the scene and hold Up. | Throttle accelerates to `max_speed` and holds; releasing Up coasts to a stop. |
| 3 | Hold Down while moving forward, then at a stop. | Brake decelerates to 0 first and only then reverses, capped at `max_reverse_speed`. |
| 4 | With the scratch source active, test steering at 0 speed / full speed / in reverse. | No turning at 0 speed; turn rate scales with speed; turning inverts in reverse; travel direction matches heading (no sliding). |
| 5 | Drive into the wall. | Car slides along it, speed visibly reduced, car never destroyed; repeated contact does not tunnel or jitter. |
| 6 | Remove the scratch source and discard the local scene changes. | No scratch files or scratch wiring are committed; `main.tscn` already wires each car to `../ServerInput`. |

Scratch keyboard source:

```gdscript
extends Node

func get_input(_slot: int) -> Vector2:
	return Vector2(
		Input.get_axis("ui_left", "ui_right"),
		Input.get_axis("ui_down", "ui_up"),
	)
```

Record: date, pass/fail per step, Godot version. The scratch keyboard source
must not end up committed; the production path is `ServerInput`.

### Parking task (`game/scripts/task_manager.gd`)

Status 2026-11-10: automated headless coverage landed with #46
(`game/tests/run_tests.gd`: map data, rotation/exclusivity, tolerance
boundaries, hold reset, disconnect/kick, exactly-once completion). The
hardware drive check below is written but pending: no target laptop/TV run
yet, so the MFD acceptance matrix row 3 stays Pending.

Run on the target laptop with one fake controller, then repeat with four.

| # | Step | Pass condition |
|---|------|----------------|
| 1 | Start the server, connect the fake controllers, run the game, press `Enter`. | Each connected slot is assigned a distinct `A-01`–`A-04` target with a beacon in its slot color; empty slots get nothing. |
| 2 | Drive (scratch keyboard source or fake input) clearly inside the target, centered and aligned, below the parked speed. | The task completes after 0.5 s; `task_completed` logs once with center offset, angle, and hit count. |
| 3 | Re-enter the same spot after completion. | No second completion is recorded. |
| 4 | Leave before 0.5 s, or roll through above 40 px/s, or stop with a corner outside. | No completion; the hold timer resets. |
| 5 | Disconnect one fake controller mid-round, then reconnect it. | That car stops, its task stays reserved, and reconnecting resumes the same task. |

Record: date, commit, pass/fail per step, Godot version, controller count.
Do not mark the MFD parking row as passed without the target-hardware run.

### Debug drive (F12, serverless playtest)

Debug-only aid in `game/scripts/server_input.gd` for testing scoring with no
server or controller. Run the game without starting the server and press
`F12`: a local round starts for slot 1 and the arrow keys
(`ui_left`/`ui_right`/`ui_up`/`ui_down`) steer car P1. Parking, scoring,
results, and the timer all run locally; server sends are skipped while
disconnected. Press `F12` again to return to the lobby. `F12` is refused while
connected, so it can never hijack a real round. Covered by the
`_test_debug_drive` headless test; not an MFD acceptance path. The Phaser
client works the same way and also lets `Enter` start the next debug round from
the results (Vitest: `roundController.test.ts`).

## CI Plan

Free-tier GitHub Actions; component jobs start after scaffolding. Tooling
details, triggers, and the "do not add yet" list live in
`06-development/tooling-plan.md`.

- `server`: `go test -race ./...`, `go vet ./...`, build.
- `controller-android`: Gradle `assembleDebug`; cache Gradle; upload APK artifact.
- `game`: import the project headless and run `game/tests/run_tests.gd`; export
  is manual/tagged if CI is too slow.
- Docs: `mkdocs build --strict` when documentation, `mkdocs.yml`, or
  `requirements-docs.txt` change.
- Sample environments: build the Go server and `fakecontroller`, start the
  server, check `/healthz`, and run a two-client, five-second controller
  sample — `.github/workflows/sample-environments.yml`.
- Required for merge when branch protection is enabled: Go tests/vet and Godot
  headless tests; the Android build joins when `controller-android/` is
  scaffolded. Branch protection is still a repository-settings task.

Server commands are documented above and in `server/README.md`. Godot commands
are documented above. Report any check that could not run.

## Developer Setup Check

Run after changing `scripts/setup.sh`, `scripts/setup.ps1`, or the Git hooks:

1. In a fresh clone, `test -x scripts/setup.sh` succeeds on Linux/macOS. From
   the repository root, `./scripts/setup.sh` exits 0 on Linux/macOS and Windows
   Git Bash (`sh scripts/setup.sh` is equivalent). On Windows PowerShell, run
   `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1`
   and confirm it exits 0.
2. `git config --local --get core.hooksPath` prints `.githooks`.
3. On Linux/macOS, `test -x .githooks/pre-push` succeeds. From Windows
   PowerShell, `git ls-files -s .githooks/pre-push` reports the mode `100755`.
4. On Linux/macOS or Git Bash, a synthetic push to `main` is blocked by the
   hook; a push to another branch is allowed:

   ```sh
   printf 'refs/heads/topic %s refs/heads/main %s\n' \
     "$(git rev-parse HEAD)" \
     "0000000000000000000000000000000000000000" | .githooks/pre-push
   ```

   The first command must exit 1. Repeat it with `refs/heads/topic` as the
   remote ref and expect exit 0. Run this check in Git Bash on Windows;
   PowerShell has no POSIX `printf`/`sh`.

5. On Windows, confirm that `setup.ps1` (or `setup.sh` under Git Bash) sets
   the hook path and that Git for Windows executes the `pre-push` hook and
   rejects a push to `main`. The hook is a POSIX shell script and runs through
   Git's bundled shell. This check must be run on a Windows machine before
   relying on the hook there.

## Documentation Site Checks

Run before merging a documentation or site-config change:

1. Install the pinned toolchain: `pip install -r requirements-docs.txt`.
2. `mkdocs build --strict` succeeds.
3. The generated site has the router as its home page, no `_templates/` pages,
   and no broken relative links reported by `--strict`.
4. After a deployment from `main`, open
   <https://pszlbit.github.io/ProszkowskaDrift/> and check the home page, a deep
   page, navigation, search, and the 404 page with styles loaded.

## Festival Rehearsal

Before the event, run the full checklist from
`06-development/festival-operations.md`:

1. Cold start: power, router, laptop, TV, tablets, server, game.
2. Four-player round; measure setup and round turnover.
3. Disconnect one tablet mid-round; reconnect.
4. Kill the game process; verify auto-restart and reconnect.
   Supervisor-specific check: start the server with `--game-binary <path>` (and
   `--game-project`/`--game-args` as needed), kill the game process, and confirm
   the supervisor restarts it and the session returns to `Attract`. Repeat until
   the configured `--game-max-restarts` is exceeded and confirm the supervisor
   stops with a `game crash loop` error. Record the command, commit, and result.
5. Kill the server; verify supervisor restart and tablet reconnect.
6. Simulate router failure; execute the hotspot fallback.
7. Run for 30–60 minutes continuously; watch heat, battery, memory, logs.
8. Reset for the next group; confirm no personal data or scores leak between
   groups.

M3 recovery checks: disconnect all four tablets past the 10 s all-disconnected
grace period, verify the round pauses, then reconnect and resume. Also verify
the game/server restart drills above. These are M2 stretch/M3 checks, not MFD
acceptance criteria.

## Bug Triage

- `P0`: festival/demo cannot run; data loss; crash loop. Fix immediately.
- `P1`: core round or four-player flow broken; workaround is painful. Fix before
  the next demo.
- `P2`: polish, rare edge case, non-blocking visual issue. Schedule.
- `P3`: nice-to-have or post-MVP.

Every bug issue includes steps to reproduce, expected/actual, build/commit,
tablet model, and whether it reproduces on hardware.

## Privacy in Tests

Use fake tokens, fake slot labels, and no real names. Do not commit logs or
screenshots containing personal data. Session test data is ephemeral.

## Phaser Game Tests (D-43, D-63)

Since H6 (D-63), the Phaser game is the hosted game module
`games/proszkowska-drift`, and the local Phaser client in `game/` is removed;
the Godot tests above stay the gate for the local system until H8. Its tests
run with the platform workspaces at the root (`npm run typecheck`,
`npm test`; Vitest project `proszkowska-drift`), the game runs in the host
page, and the end-to-end test above plays a full round. The v1 protocol and
server connection tests and their Go-server integration run are removed with
the local client; the Playwright smoke of the local page is replaced by the
end-to-end test. Hosted-module tests in `games/proszkowska-drift/tests/host`:
`inputMapping.test.ts` (interim layout buttons to steer and throttle),
`roundLength.test.ts` (`roundSeconds` default, clamping, invalid values),
`feedback.test.ts` (spot, parked, rank texts, ordinals, collision buzz
throttle), and `driftSession.test.ts` (players and input from the room,
reconnect sequence, stale input, phase reports for start, pause, resume,
reset, and results, a late pause after the round ended reporting the results
again, spot, parked, and rank feedback, the status sent again to a phone that
rejoins, a reloaded page resetting a lost round, a host reconnect (missed
results reported, a room pause followed, slots taken from `room_state`),
collision buzzes, the debug round refused while a player is
connected and stopped when one joins, listener disposal). The round
controller tests drop the host keys and the v1 connection loss and check that
a pause or resume the phase does not allow is ignored (D-63).

The record below is the state before H6 (2026-12-19). Commands then (run from
the repository root; the scaffold was in `game/`):

```powershell
npm --prefix game ci
npm --prefix game run typecheck
npm --prefix game test
npm --prefix game run build
```

Status (2026-12-19, before H6): the scaffold, the pure logic, the server connection, and
the P5 car model, MFD layout, and the P6 round controller are in place with
Vitest tests (227 unit tests; 6 integration tests run with `PD_SERVER_INTEGRATION=1`): round clock, slot input store, MFD score model,
protocol parsing and validation, parking detector, task assignment, task manager,
server connection, car model, wall collision, map layout, round lifecycle (start,
pause with time excluded, reset, end, kick, early finish, expiry, connection
loss abandoning the round, mid-round join, collisions ignored outside play,
completion time on the round clock, car presence, F12 debug round and its Enter
restart, host keys), HUD text formats, and the art sheet
selection (purchased sheet per file, else the placeholder; frames on the 48 px
grid). The Playwright smoke (`game/tests/e2e`) checks that the page loads, four cars
render, F12 starts a round, and no console errors are logged; it runs in CI. The
screenshot comparison is not yet added. The
render scene has no automated test yet; it was checked by hand in the browser
(`game/` dev server, P1 drives with the arrow keys and stops at the north wall).
The purchased-art render (D-48) was checked by hand on 2026-12-15 with the pack
installed: the console logs "3 of 3 sheets from the purchased pack", and the
asphalt, bays, bumps, planters, and the four slot-colored cars render at
1920×1080. The run without the pack was checked by hand on the same day, with
`game/assets/Large Parking Lot/` renamed: the console logs "0 of 3 sheets from
the purchased pack", there are no console errors, and the map and four cars
render with the placeholder art (the placeholder cars share one color; the slot
badges tell them apart). The unit test and the CI smoke, which has no purchased
pack, also cover the fallback. The look on the target laptop and TV is not yet
checked (P7).

Integration against the Go server (P4 exit), skipped by default:

```powershell
$env:PD_SERVER_INTEGRATION = "1"
npm --prefix game test
Remove-Item Env:PD_SERVER_INTEGRATION
```

It builds `server/cmd/server` and `server/cmd/fakecontroller` with Go, then runs
handshake, four joins, start, input, pause, resume, reset, and kick (6 tests).

- Type check: `tsc --noEmit` with strict mode.
- Unit tests: Vitest for pure logic (protocol, input store, round clock, score
  model, task logic, parking detector), written test-first.
- Browser smoke: Playwright loads the page, checks four cars render, starts the
  F12 round, and reports no console errors (automated, in CI). A screenshot
  comparison with a reference made from placeholders only is not yet added.

Manual, recorded with date, browser version, laptop OS, and commit. M-P1-03,
M-P7-01, and M-P7-02 are superseded by H8 and M-H6-DRIVE (D-63); M-P5-ART now
runs as `npm run build` plus M-H6-DRIVE with
`games/proszkowska-drift/assets/Large Parking Lot/` present, then absent:

| ID | Check | Pass criterion |
|---|---|---|
| M-P1-01 | Spike render: four cars and the MFD map at 1920×1080 fullscreen | p50 and p95 frame time and worst frame recorded; 60 FPS average |
| M-P1-02 | Spike latency with four controllers (method of #14) | Input-to-visible ≤100 ms, p50 and p95 recorded |
| M-P1-03 | Kiosk: fullscreen, no browser UI, host key capture | Host keys reach the server; no tab or address bar visible |
| M-P6-01 | Cars hold still outside play (F12 debug round, then with the server: pause and results) | A moving car stops at once on pause or when the results show; no hit is added after the results |
| M-P6-02 | Absent slots with the server: disconnect one tablet mid-round, then kick another | The disconnected car stops at once and is drawn half-faded; the kicked car returns to its spawn and is drawn faded |
| M-P5-ART | Art with and without the purchased pack: run `npm --prefix game run dev` with `game/assets/Large Parking Lot/` present, then with it renamed | With the pack: console reports 3 of 3 purchased sheets and the map shows asphalt, painted bays on the spot rects, bump sprites, planters with bushes, and red/blue/green/yellow cars. Without it: the page loads with placeholder art and no console errors. `git status --ignored` shows no tracked file from the pack. |
| M-P7-01 | Parity replay on Godot and Phaser | Per-slot task status, collisions, completion order, and scores match, or each difference is explained |
| M-P7-02 | Reconnect during a round | Slot is reserved and reclaimed; car resumes as in the Godot client |
