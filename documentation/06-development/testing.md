# Testing Strategy

Status: Implemented
Last updated: 2026-12-23

This is the test strategy of the hosted platform. The tests of the retired local
system (Go server, Godot game, Android controller) were removed with it at the
cutover (D-67); their history is in the decision log and `sprint-reviews.md`.
Open real-device measurements are tracked by the H7 checks below.

## Goals

- Protect the game rules that affect fairness and fun: task assignment,
  parking detection, scoring, and round flow.
- Protect the room boundary: slots, input validation, reconnects, host
  authority, and gamemaster sign-in.
- Prove the platform works on real phones (Android Chrome, iOS Safari), the
  gamemaster laptop and display, and a venue-like network.
- Keep tests cheap enough for a four-person team and free-tier CI.

## Test-First Practice

- **Pure logic:** write the test first for game rules, scoring, task
  assignment, room and slot logic, input validation, and protocol parsing.
  Red → green → refactor.
- **UI, visual, and device behavior:** write the manual check first in the
  issue or in this file, then implement and run it on the real device.
- **Bug fixes:** add a regression test first when practical; otherwise document
  the manual reproduction and fix verification.
- **Spikes:** exempt from test-first, but must record what was measured and the
  conclusion (D-18).
- **Coverage:** cover decisions, boundaries, and edge cases that can break a
  round or an event. Do not chase a coverage percentage.
- **Determinism:** unit and contract tests must not depend on real time, a real
  network, or a real phone. Use fakes and fixed clocks.
- **Speed:** keep the PR test suite fast enough to run on every pull request.

## Test Layers

| Layer | What | Where | When |
|-------|------|-------|------|
| Unit | Game rules, scoring, task assignment, room and slot logic, validation | `games/*`, `packages/*` | Every PR |
| Contract | Protocol parsing, versioning, error codes, manifests | `packages/protocol` | Every PR |
| Worker and Durable Object | Room create and resume, hibernation, alarms, sign-in, limits | `apps/worker/test` in workerd | Every PR |
| Front end | Host page and controller shell components and logic | `apps/host`, `apps/controller` (happy-dom) | Every PR |
| End-to-end | One signed-in host and phone contexts on `wrangler dev`: join, input, kick, reconnect, a full round | `e2e/` (Playwright) | Every PR |
| Device checks | Touch, wake lock, fullscreen, vibration, latency, frame rate, quota | Real phones, laptop, TV, `*.workers.dev` | Before an event and every controller, display, or network change |
| Event rehearsal | Full setup, queue, failure drills | Venue-like setup | Before the event |

## Hosted Acceptance Checks (H7)

These checks are manual until they are run and recorded here with the date,
devices, and commit. Do not mark a check passed from the local emulation.

State on 2026-12-22: the platform is deployed by Workers Builds, and #108 was
closed on 2026-12-21 with the note that the checks were done manually. No
devices, dates, or figures were recorded, so every row stays Pending until
someone enters them here.

| # | Area | Check | Pass condition | Status |
|---|------|-------|----------------|--------|
| 1 | Join | Scan the QR code with four real phones (Android Chrome and iOS Safari) | Four phones get distinct slots and colours and the lobby shows them | Pending (M-H7-DEPLOY) |
| 2 | Display | Fullscreen host page on the TV | Whole map, four labelled cars, targets, scoreboard, and timer readable from the couch; no chrome visible | Pending |
| 3 | Parking task | Each player completes a task | Targets are exclusive, parking needs all corners inside and a 0.3 s hold (D-42), the score increases once | Pending |
| 4 | Reconnect | Airplane mode on one phone for 10 s | Only that car stops; the phone reclaims its slot and colour | Pending |
| 5 | Latency and frame rate | Slow-motion video, at least 20 presses per phone | p95 input-to-visible ≤100 ms (p50 recorded; the p95 convention does not change D-23); 60 FPS on the laptop | Pending |
| 6 | Quota | Read Durable Object requests after one hour of play | Requests per hour recorded; an estimate below one event day needs a new decision (Workers Paid or WebRTC) | Pending |
| 7 | Reset and privacy | Run two groups | No names, accounts, or previous-group scores remain | Pending |

Latency method: capture the phone and the TV in the same frame with a
slow-motion camera, record the time from the touch to the first visible car
response, and report p50 and p95, the camera frame rate, the phone, the browser,
the display, and the commit. If the camera cannot resolve the target frame rate,
the result is inconclusive, not a pass.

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
- `playerName.test.ts` (D-65): name normalization (whitespace, control and format
  characters, unpaired surrogates, 12 and 13 code points, emoji); the `name`
  fields; an invalid name never rejects `join`.
- `roomCode.test.ts`: code alphabet and length, generator with an injected
  random source.

Room logic (D-56) is in `packages/room-core`. Its Vitest suites were ported
from the Go session and validation tests of the retired local server (removed
in D-67); the cases are now the specification:

- `limits.test.ts`: `Sequence` and `RateLimiter`.
- `slots.test.ts`: slot order, labels and colors, `maxPlayers` from the
  manifest, duplicate token, reconnect, leave, kick and blocked token, end.
- `slotList.test.ts` (D-72): moving up when a smaller game is picked (#138) and
  after a kick, only between rounds; away players kept while there is room; input,
  feedback, and restore after a move.
- `names.test.ts` (D-65): the name reaches the host and its own player only;
  kept across disconnect, leave, and restore; replaced by a new one; removed on
  kick and room end; duplicates allowed.
- `host.test.ts`: host resume and auth, the host-command transition table,
  `minPlayers` for start, host phase (a reported `ready` or `attract` without
  a round id clears the round, D-63), `select_game`, feedback routing, no
  tokens in outbound messages.
- `input.test.ts`: phase gating, schema and sequence checks, rate limit per
  slot, reconnect keeps the rate window, abuse thresholds (10 invalid,
  20 rate-limited), custom payloads.
- `timers.test.ts`: all-disconnected pause, host grace, empty and idle room,
  snapshot JSON round trip, dirty flag.

Not ported from the Go tests: the controller idle timeout (there is none in
protocol v2, D-56), the `hello` token check (token format is checked in
`packages/protocol`), and a negative first `seq` (v2 rejects it).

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
  checks, host resume, join, a normalized player name (D-65), start, input forwarding and schema rejection,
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
- `controllerConnection.test.ts`: socket URL; join on open; the player name in
  every `join`, also after a reconnect (D-65); welcome, phase,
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
- `tokens.test.ts`: every button kind, on white and on cobalt, has a different
  fill at rest, hovered, and pressed, with its label at a contrast of at least
  4.5:1 in both states.

The controller shell (`apps/controller/tests`, happy-dom, D-60):

- `geometry.test.ts`: rounding, axis and slider ranges, joystick direction,
  clamp, and dead zone, dpad directions and diagonals.
- `inputState.test.ts`: neutral state covers the derived schema; mapped values
  pass `validateInput`; the Proszkowska Drift manifest as given.
- `layout.test.tsx`: zones in manifest order; only the zones in `stacked` are
  stacked (D-74); two fingers on two buttons; a
  button held until its last finger lifts; joystick follows its own pointer
  and springs back; dpad diagonal; axis springs back, slider holds; a lost
  pointer capture releases a button and frees a drag control; page blur or
  hiding releases every held control but keeps the slider; each drag control is
  marked as held only while its finger is down.
- `shell.test.ts`: room code from the path; player token created once,
  replaced when malformed, and available with blocked storage; custom
  controller loading.
- `controlLabel.test.ts` (D-66): control ids as sentence-case button labels.
- `app.test.tsx`: invalid link; the room code shown as tiles before joining;
  Join room (fullscreen, wake lock, `join`
  frame); the optional name sent, shown in the header, and not stored (D-65); player label and orientation lock; input only while `playing` and
  round-start vibration; layout feedback status line and vibration, invalid
  fields ignored, status cleared on a game change and kept across a rejoin,
  a status right after `welcome` kept (D-63); swap to a custom controller and back on
  `game_changed` (orientation unlocked for a custom pad without one, locked for a pad that names
  one, D-69); a second `welcome` shows the new slot and mounts the custom pad
  again (D-72); missing custom
  controller; kicked screen; room-full notice; `token_in_use` notice that
  does not blame another tab.

The host page (`apps/host/tests`, happy-dom, D-61):

- `room.test.ts`: the room view from `room_state`, joins, leaves, kicks, player
  names (D-65),
  command echoes, and reported phases (reserved slots taken from `room_state`,
  also on a fresh load, D-62; `ready` or `attract` without a round id clears
  the round, D-63); which commands each phase allows.
- `hostSdk.test.ts` (D-63): the screen module reads the room phase live.
- `gameSummary.test.ts` (D-66): the create-room page's phone summary
  (orientation, controls by type, zone counts, stacked zones) for layout and custom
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
  player names shown as plain text (D-65);
  Remove for a reserved slot of a disconnected player after a
  reload; an unreachable room with a lost session back to the sign-in gate,
  room kept; Leave room for an unreachable room; join and kick; a double click on
  Remove kicks one player only (D-72); an old refusal cleared by `room_state`; start with the test screen's `phase` report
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
- Host controls (sign-in, account menu, create room, room bar, seats, Start)
  look different at rest, hovered, and pressed; the game picker is checked for
  hover only. The game's screen is blocked in this test to keep it fast.
- The Proszkowska Drift pad on four phone sizes in landscape, from 640×300 to
  932×430: Forward is above Reverse and both fit on the screen, at least 120×56
  pixels each; Left and Right are side by side to the left of them (#142). The
  game's screen is blocked here too.
- A signed-in host opens `/?roundSeconds=5` and creates a room (code and QR
  code shown); the Proszkowska Drift screen module loads behind the lobby
  (canvas, four cars, no test screen); two phone contexts (Pixel 7, landscape) join, the first as
  "Ana"; the host lists P1 (Ana, also after its reload) and P2 as connected; Start, pressed with Space on the focused
  button (the game screen must not capture the key), shows the game screen
  and makes the phones show the round and
  each phone its spot (`Park in …`); holding Forward on phone 1 moves car 1;
  the round expires into Results on the host, `Round over` and a rank
  (`1st · … pts`) on each phone; a second round starts from the results;
  Remove shows the removed screen on phone 2; a host reload resumes the room
  with P1 connected and puts the lost round back to Ready, which reaches the
  phone and clears its status (D-63); the game switcher is usable between
  rounds; End shows the end on the phone and returns the host to the lobby.
  The full-round test has a 130 s timeout, because CI renders WebGL in
  software.

Every test that needs a game's screen waits for the game's own ready signal (its
read-only test view), for at most 60 s. The full-round test was flaky on CI until
#143, for two reasons in the game: it drew the ground cell by cell, which blocked
the page for 15 s or more in software WebGL, and its round clock ran slower than
real time below 10 FPS. `tests/frameSteps.test.ts` covers the clock at 4 FPS.

Not covered yet: real Cloudflare deployment, quota, and latency (H7); sign-in
against the real GitHub (manual check M-H3-SIGNIN below); real phones (manual
check M-H4-PHONES below); parking a car end to end (manual check M-H6-DRIVE
below; the unit tests park a car in `DriftSession`); how Super Bash Folds feels
on real phones (manual check M-H8-BASH below).

Super Bash Folds (D-68): `games/super-bash-folds/tests/engine` holds the vendored
engine's own tests, adapted where the local changes need it; `tests/host` and
`tests/pad.test.ts` cover the room session, fighter select, and phone input, and
`tests/engine/stickJump.test.ts` the up attacks that replace a stick jump (D-73). The
end-to-end test switches a room from Proszkowska Drift to Super Bash Folds and
back, checks that both phones swap their pad without a reload, picks fighters,
moves one, jumps with the stick, and rejoins during the fight. It also checks the
button diamond.

Army Rush (D-70): `games/army-rush/tests` covers the random courses (1000 seeds),
the battle odds, the match, the CPU, the room session, and the crowd layout. Another
end-to-end test switches a room of three to it: refused while all three are
connected, then P2 and P3 play as P1 and P2 once P1 is gone (#138, D-72). The
end-to-end test plays a full best of three with two phones and five-second runs,
and checks that a press moves only that player's army by one lane.

| ID | Check | Expected |
|----|-------|----------|
| M-H3-SIGNIN | With the development OAuth app in `apps/worker/.dev.vars`, local migrations applied, and `wrangler dev` running: issue an invitation with `npm run invite -w @pd/worker -- --local --origin http://localhost:8787`, open it, sign in with GitHub, open `/api/me`, create a room from the browser console, log out, open the invitation again | Sign-in lands on `/`; `/api/me` shows the e-mail; room creation returns `201`; after logout `/api/me` is `401`; the used invitation shows the `410` page |
| M-H4-PHONES | Run `npm run build`, then `npx -w @pd/worker wrangler dev --ip 0.0.0.0 --local-protocol https` and `node apps/worker/scripts/dev-host.ts` (local migrations applied). On an Android phone (Chrome) and an iPhone (Safari) on the same Wi-Fi, open the printed LAN join link and accept the self-signed certificate; tap to join, then in the dev host: `start`, press several buttons at once, turn on airplane mode for 10 s and off, `pause`/`resume`, hold a button and pull down the notification shade, `kick <slot>`, reload the page, then open the join link with one letter of the code changed | Each phone gets its own slot and color; the dev host logs every press and release, including two buttons held together; the screen stays on; Android goes fullscreen in landscape, iOS shows the rotate hint in portrait; after airplane mode the phone reconnects to the same slot; a press held through pause is sent again on resume; the held button is released when the shade opens; kick shows the removed screen, and a reload is refused; the changed code shows that the room does not exist and stops retrying |
| M-H7-DEPLOY | On the site that Workers Builds deployed from `main` (settings in `gamemaster-accounts.md`, Deploy): `curl -I` the site root, a join link, `/host/`, and `/play/`; issue an invitation with `npm run invite -w @pd/worker -- --origin https://proszkowskadrift.<account>.workers.dev`, sign in on the TV laptop, create a Proszkowska Drift room, scan the QR code with four real phones (Android Chrome and iOS Safari), play a full round, and measure input-to-visible latency (slow-motion video of a button press and the TV, at least 20 presses per phone); after one hour of play read Durable Object requests and Worker requests in the Cloudflare dashboard | The build and deploy succeed with no preview build; every shell path carries the D-64 headers; sign-in lands on the lobby; all four phones join from the QR code and drive; p50 and p95 latency and requests per hour are recorded here with date, phones, and commit; p95 above 100 ms (D-23) or a quota estimate below one festival day needs a new decision (Workers Paid or WebRTC) |
| M-H6-DRIVE | With local migrations applied, `npm run build`, `npx -w @pd/worker wrangler dev --ip 0.0.0.0 --local-protocol https`, and a signed-in host page on the laptop (M-H5-HOST): create a Proszkowska Drift room, press F12 with nobody joined, then join one real phone (LAN link as in M-H4-PHONES), press F12 again, start, drive into the assigned spot, hold Left or Right together with Forward and with Reverse on an Android phone and an iPhone, hit a wall, let a second round expire, and watch the frame rate (browser performance overlay) | The F12 debug round runs with the arrow keys and stops when the phone joins; F12 is refused while the phone is connected; Forward is above Reverse, both are easy to hit with the right thumb, and the car steers while either is held (#142); the phone shows `Park in <spot>`, buzzes on the wall hit, shows `Parked! +<points>` with a longer buzz, and its rank at the results; the TV shows the scoreboard and results; 60 FPS on the laptop. Record date, browser, and commit; real-phone latency is measured in H7 |
| M-H8-LOOK | With `npm run build` and `npx -w @pd/worker wrangler dev` (local migrations applied, signed in as in M-H5-HOST): open the sign-in, create-room, and room pages at 1280 and 390 px wide; tab through each page; point at and press each control; turn on reduced motion in the OS and join a player; put the room page fullscreen on the TV and read it from the couch (about 3 m); open the join link on a real phone in portrait and landscape and play a round (D-66) | Nothing overflows or overlaps at either width; every control shows a visible focus ring (white on cobalt, cobalt on white) and changes when pointed at and again when pressed; with reduced motion a joining seat appears without the reveal; from the couch the room code tiles, the QR code, and seat labels are readable; on the phone the code tiles match the TV, Join room is reachable with a thumb, it reacts to a tap and does not stay highlighted afterwards, pressed buttons turn rose, and held sticks and sliders get a rose ring. Record date, TV, phones, and commit |
| M-NAMES | With `npm run build` and `npx -w @pd/worker wrangler dev --ip 0.0.0.0 --local-protocol https` (signed in as in M-H5-HOST), open the join link on an Android phone (Chrome) and an iPhone (Safari): type a 12-character name with the keyboard open, join with the keyboard's Go key on one and with Join room on the other, turn each phone to landscape, turn airplane mode on for 10 s and off, then reload and join with the field empty; join another phone with an emoji name and one without a name; remove a named player (D-65) | The page does not zoom in on the field; Join room can be reached with the keyboard open; the keyboard closes on joining; the lobby shows each name beside its slot label and colour, and `P<n>` for the player without one; the name survives the reconnect and the reload; the removed seat shows Open without the name. Record date, phones, and commit |
| M-H8-BASH | With `npm run build` and the LAN setup of M-H4-PHONES, signed in as in M-H5-HOST: create a Super Bash Folds room, join an Android phone (Chrome) and an iPhone (Safari), play three rounds with different fighters and one alone against the CPU; in each use every button, jump and double jump with the stick, also while running and while pressing buttons, an up smash and an up special from the ground, a strong attack, and a grab with a throw; pull down the notification shade while running; pause and resume; listen to the TV (D-68) | Both players find all four buttons without looking at the phone; nobody jumps by accident while running; no tap is lost and no direction sticks; the phone buzzes on a hit and a lost life and shows the lives; music and effects play and stop on pause; the damage and lives are readable from the couch; 60 FPS on the laptop. Record what players mix up, date, phones, and commit |
| M-RUSH | With `npm run build` and the LAN setup of M-H4-PHONES, signed in as in M-H5-HOST: create an Army Rush room, join an Android phone (Chrome) and an iPhone (Safari), show the host page fullscreen on the TV, and play three rounds, then one alone against the CPU; tap twice quickly to cross two lanes; turn on airplane mode for 10 s during a run; pause and resume; remove a player during a run (D-70) | Both players know at once which army is theirs; the gates are readable from the couch in time to choose; no tap is lost; the army runs on without its phone and the player gets it back; the CPU takes a removed player's army; 60 FPS on the laptop. Record whether the speed and the luck in the battle feel right, date, phones, and commit |
| M-H5-HOST | With the development OAuth app in `apps/worker/.dev.vars`, local migrations applied, `npm run build`, and `npx -w @pd/worker wrangler dev` (Chrome or Firefox): open `http://localhost:8787/` signed out, sign in with GitHub, create a room on the laptop connected to the TV, press Fullscreen, open the join link in two phone-sized browser windows, start, reload the host page during the round, End, create a second room, press Sign out in it, and sign in again | Signed out shows only the sign-in button; after sign-in the lobby shows the e-mail; the room code and QR code are readable from across the room in fullscreen; the reload resumes the same room and both players keep their slots; End returns the host to the create-room page; Sign out in the room returns to the sign-in page. Scanning the QR code with real phones is part of the H7 check on `*.workers.dev`, because the join link of a local host page points at `localhost` |

CI: `.github/workflows/platform.yml` (type check, build, unit tests, and the
end-to-end test).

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

## Event Rehearsal

Before an event, run the full checklist from
`06-development/festival-operations.md`:

1. Cold start: laptop, TV, internet, sign-in, room, QR code.
2. Four-player round; measure setup and round turnover.
3. Disconnect one phone mid-round; reconnect.
4. Reload the host page mid-round; confirm it resumes the room.
5. Switch the laptop to a hotspot; confirm the host reconnects or a new room
   works.
6. Run for 30–60 minutes continuously; watch heat, battery, and the request
   count in the Cloudflare dashboard.
7. Reset for the next group; confirm no personal data or scores leak between
   groups.

Recovery checks: disconnect all phones past the 10 s all-disconnected grace
period, verify the round pauses, then reconnect and resume.

## Bug Triage

- `P0`: an event cannot run; data loss; crash loop. Fix immediately.
- `P1`: core round or four-player flow broken; workaround is painful. Fix before
  the next demo.
- `P2`: polish, rare edge case, non-blocking visual issue. Schedule.
- `P3`: nice-to-have or post-MVP.

Every bug issue includes steps to reproduce, expected/actual, build/commit,
phone model and browser, and whether it reproduces on a real device.

## Privacy in Tests

Use fake tokens, fake slot labels, and no real names. Do not commit logs or
screenshots containing personal data. Room test data is ephemeral.

## Phaser Game Tests (D-43, D-63)

The Phaser game is the hosted game module `games/proszkowska-drift`. Its tests
run with the platform workspaces at the root (`npm run typecheck`, `npm test`;
Vitest project `proszkowska-drift`), the game runs in the host page, and the
end-to-end test plays a full round. Pure-logic suites cover the round clock, slot
input store, MFD score model, parking detector, task assignment and manager, car
model, wall collision, map layout, round lifecycle (start, pause with time
excluded, reset, end, kick, early finish, expiry, mid-round join, collisions
ignored outside play, completion time on the round clock, the F12 debug round and
its Enter restart), HUD text formats, and the art sheet selection (purchased
sheet per file, else the placeholder; frames on the 48 px grid).

Hosted-module tests in `games/proszkowska-drift/tests/host`:
`inputMapping.test.ts` (interim layout buttons to steer and throttle),
`roundLength.test.ts` (`roundSeconds` default, clamping, invalid values),
`feedback.test.ts` (spot, parked, rank texts, ordinals, collision buzz
throttle), and `driftSession.test.ts` (players and input from the room,
reconnect sequence, stale input, phase reports for start, pause, resume, reset,
and results, a late pause after the round ended reporting the results again,
spot, parked, and rank feedback, the status sent again to a phone that rejoins,
a reloaded page resetting a lost round, a host reconnect (missed results
reported, a room pause followed, slots taken from `room_state`), collision
buzzes, the debug round refused while a player is connected and stopped when one
joins, listener disposal). The round controller tests check that a pause or
resume the phase does not allow is ignored (D-63).

Manual, recorded with date, browser version, laptop OS, and commit. M-P5-ART
runs as `npm run build` plus M-H6-DRIVE with
`games/proszkowska-drift/assets/Large Parking Lot/` present, then absent:

| ID | Check | Pass criterion |
|---|---|---|
| M-P1-01 | Fullscreen host page with four cars and the MFD map at 1920×1080 | p50 and p95 frame time and worst frame recorded; 60 FPS average |
| M-P6-01 | Cars hold still outside play (F12 debug round, then with the room: pause and results) | A moving car stops at once on pause or when the results show; no hit is added after the results |
| M-P6-02 | Absent slots: disconnect one phone mid-round, then kick another | The disconnected car stops at once and is drawn half-faded; the kicked car returns to its spawn and is drawn faded |
| M-P5-ART | Art with and without the purchased pack: `npm run build` and the host page with `games/proszkowska-drift/assets/Large Parking Lot/` present, then renamed | With the pack: console reports 3 of 3 purchased sheets and the map shows asphalt, painted bays on the spot rects, bump sprites, planters with bushes, and red/blue/green/yellow cars. Without it: the page loads with placeholder art and no console errors. `git status --ignored` shows no tracked file from the pack. The pack is local only; hosting art assets is #129 |
