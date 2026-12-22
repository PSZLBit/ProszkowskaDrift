# ADR-0006: Hosted Web Platform with Phone Controllers on Cloudflare

Status: Implemented
Last updated: 2026-12-22
Date: 2026-12-15
Owner: Brzana

This ADR records decisions D-49 to D-52 (2026-12-15), D-53 (deploy path),
D-54 (gamemaster accounts, 2026-12-19; see the amendment below), D-55
(protocol v2 finalized in H1, 2026-12-19), D-56 (room-core reducer in H2,
2026-12-19), D-57 (Worker and Room Durable Object in H3, 2026-12-19), and D-58
(GitHub-only sign-in, invitation and deletion process, 2026-12-19), and D-59
(sign-in hardening, 2026-12-19), D-60 (phone controller shell in H4,
2026-12-19), D-61 (host page in H5, 2026-12-19), and D-62 (reserved slots
in `room_state`, host session check, 2026-12-19). It changes the runtime
model from ADR-0001, ADR-0002, and ADR-0003, and D-67 (2026-12-21) records the
cutover (phase H8 in
[`hosted-platform-plan.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/06-development/hosted-platform-plan.md), Git history): the Go
server, the Kotlin tablet controller, and the Godot game were removed, and the
documentation describes the hosted platform as implemented. The sections below
keep their original wording, so statements such as "until the cutover" describe
the state at the time they were written.

## Context

The MVP runs on one laptop in a local network. The laptop runs the Go server and
the game client and drives a TV. Four Samsung tablets with Android 4.4.2 (API 19)
run a native Kotlin controller and connect over `ws://` (D-20, D-21, D-22). One
game is supported, with four fixed slots, and no internet is used.

The team wants a different product shape:

- A **hosted** backend, reachable from the internet, so no laptop server and no
  dedicated router are needed.
- A **gamemaster** opens a web page in any browser. That page is the game screen
  (on a TV or monitor) and shows a **QR code**.
- Players scan the QR code with their **own phones** and get a **web controller
  chosen for the selected game**, loaded on demand.
- **Many games**, each with its own controller. Proszkowska Drift becomes the
  first game.
- The hosting must be **free** for now.

Constraints that stay in force:

- No accounts, names, photos, or personal data; transient state only (D-12,
  D-25).
- Target 60 FPS display, 20–30 Hz effective input, ≤100 ms input-to-visible
  response (D-23). The measurement now runs over the internet.
- The controller is an untrusted input source and never renders or simulates
  the game.
- The game client stack from D-43 (Phaser 3 + TypeScript, Vite, Vitest,
  Playwright) stays.
- The controller input scheme for Proszkowska Drift stays `TBD` (D-14).

Android 4.4 cannot be a target any more. Its last Chrome (81) and its system
trust store do not accept current Let's Encrypt chains, so a hosted HTTPS
controller does not load on the old tablets.

## Options Considered

### Where the game runs

1. **In the gamemaster's browser (selected).** The host page simulates, scores,
   and renders. The backend manages rooms, slots, validation, and message
   routing. *Pros:* reuses the Phaser client and its pure logic; the backend
   stays small and cheap; the screen has no network hop for rendering. *Cons:*
   the host browser is trusted for its own room only, which is acceptable for
   casual games with nothing at stake.
2. **On the server.** The server simulates and streams state to the screen.
   *Cons:* real-time simulation per room costs CPU, which rules out a free plan,
   and every game needs server code.

### Hosting

1. **Cloudflare Workers + Durable Objects, free plan (selected).** One Durable
   Object per room holds the WebSockets with the Hibernation API; the Worker
   serves the static bundles with Workers Static Assets. *Pros:* free, TLS and a
   `*.workers.dev` domain included, no server to administer, rooms isolated by
   design, local development with `wrangler dev`. *Cons:* the backend must be
   TypeScript (Workers do not run Go), so the Go server is ported; the free
   plan has a daily request quota (see D-50).
2. **Free VM (for example Oracle Cloud Always Free) with the Go server.**
   *Pros:* keeps the Go code. *Cons:* a payment card at sign-up, OS updates,
   TLS, restarts, and monitoring are the team's job.
3. **Cloudflare Pages alone.** Static hosting only; it cannot hold WebSockets.
   Rejected.
4. **Paid VPS or PaaS (Hetzner, Fly.io).** Not free. Kept as a fallback if the
   free quota is not enough.

### Controller per game

1. **Declarative layout with an optional custom module (selected).** A game
   manifest describes the pad (buttons, axes, joystick, d-pad, slider). A
   generic shell renders it. A game that needs more ships its own controller
   module, which the shell loads with `import()`. *Pros:* most games need no
   controller code; the server can validate input against the declared schema.
2. **Custom code for every game.** *Cons:* more code per game, no generic input
   validation.
3. **Declarative only.** *Cons:* too limited for unusual games.

### Old tablets

1. **Drop the tablets and the Kotlin app (selected).** Players use their own
   phones.
2. Keep the Kotlin app as a second client type. *Cons:* two clients to maintain,
   and the tablets would need a TLS workaround.

### Offline mode

The team chose a **hosted-only** mode. A local LAN mode is not planned. Events
without internet are not supported unless a new decision adds a local mode.

## Decision

- **D-49 — Hosted web platform.** The product becomes a hosted multi-game party
  platform. The gamemaster's browser page is the game screen and the room owner.
  Players join with their phones by QR code. The Android 4.4 tablets and
  `controller-android/` are retired at cutover. The game simulates and scores in
  the host page; the backend owns rooms, tokens, slots, phases, kick, and input
  validation. Hosted-only; no offline or LAN mode.
- **D-50 — Cloudflare Workers + Durable Objects on the free plan.** The backend
  is a TypeScript Worker with one `Room` Durable Object per room, using the
  WebSocket Hibernation API, alarms for timers, and Durable Object storage for
  the small room state that must survive hibernation. The Worker serves all
  front-end bundles as Static Assets. Deployment is by Cloudflare
  Workers Builds, the Git integration, from `main` to a `*.workers.dev` domain
  (D-53, 2026-12-19; replaces `wrangler deploy` from GitHub Actions). The Go server in `server/` is
  ported to TypeScript and removed at cutover. Workers Paid ($5/month) is the
  fallback if the free quota is not enough; it needs no code change.
- **D-51 — Game modules and controller manifests.** Each game is a package
  under `games/<id>/` with a `manifest.json` (id, version, name, player range,
  controller definition), a screen module (`GameModule`), and an optional
  controller module (`ControllerModule`). The controller definition is either a
  declarative `layout` or a `custom` module with an input schema. Game and
  controller code comes only from this repository; no third-party uploads.
- **D-52 — Protocol version 2.** WebSocket + JSON with the same envelope and
  `v: 2`. Rooms, host resume, generic schema-based input (`axes`, `buttons`),
  send-on-change input with a keepalive, and pass-through game messages. The
  contract is [`protocol.md`](../06-development/protocol.md), finalized
  in H1 (D-55). Protocol version 1 stays the implemented contract until
  cutover.

## Consequences

- **Superseded at cutover:** D-07 (layout), D-08 and D-20 (Android controller,
  ADR-0002), D-10 (one tablet per player, four slots), D-21 (fixed tablets,
  auto-connect), the Go server and laptop process model in D-22 and ADR-0001,
  D-26's "web host panel is Post-MVP" (the host page is now the core), and D-37
  (game process supervisor). ADR-0003's reconnect rules carry over to rooms; its
  laptop, launcher, and crash-restart parts are replaced. D-43 to D-46 stay:
  the game client is Phaser 3 + TypeScript.
- **Repository:** the layout becomes `apps/worker`, `apps/host`,
  `apps/controller`, `games/<id>`, `packages/protocol`, `packages/room-core`,
  `packages/sdk`, and `documentation/`, with root npm workspaces. `server/`,
  the Godot files in `game/`, and `controller-android/` are removed at cutover
  (H8). History stays in Git.
- **Language set:** TypeScript only. Go and Kotlin leave the stack at cutover.
- **Trust boundary:** the host page is trusted only inside its own room. The
  backend never trusts game results across rooms and stores no scores.
- **Privacy:** random player and host tokens in `localStorage`; room state is
  deleted when the room ends or expires. No IP addresses are stored beyond
  Cloudflare's own rate limiting. Gamemaster accounts (D-54) are the only
  personal data: provider user ID and e-mail address, see the amendment below.
- **Quota:** on the free plan, incoming WebSocket messages count 20:1 against
  100,000 Durable Object requests per day. Four players at 25 Hz is about
  18,000 requests per hour, which is roughly five and a half hours of
  four-player play per day. Send-on-change input, hibernation-safe ping
  auto-responses, and change-only host feedback reduce this. The quota resets
  at 00:00 UTC.
- **Latency:** the Durable Object runs near the host that creates the room. The
  ≤100 ms target is measured on real phones (H7). If it fails, a WebRTC data
  channel between phone and host, with the Durable Object only as signalling, is
  the planned option; it needs a new decision.
- **Docs and process:** AGENTS.md, the router, the glossary, and the
  architecture document record the planned change now. The full rewrite of
  `architecture.md`, `protocol.md`, `roles-sessions.md`, `requirements.md`,
  and `festival-operations.md` happens at cutover, when the code supports it.

## Amendment 2026-12-19: Gamemaster Accounts (D-54)

Players still have no accounts. The gamemaster role changes:

- **Invite only.** An administrator issues a single-use, expiring invitation
  link. Redeeming it creates the gamemaster account. No self-registration.
- **Sign-in required to host.** A gamemaster signs in with GitHub (OAuth;
  Google was dropped by D-58). Only the provider user ID and e-mail address are requested. The
  Worker issues a session cookie; `POST /api/rooms` and host WebSocket
  upgrades require it. Host resume still uses the host token from the room.
- **Storage.** Cloudflare D1 holds accounts and invitations only. Room state,
  tokens, slots, and scores stay in Durable Objects and are not written to D1.
  D1 is the only new storage component and is allowed for this purpose by
  D-54; AGENTS.md is amended to match.
- **Personal data.** Stored: provider user ID, e-mail address, invitation and
  login dates. Not stored: names, photos, or other profile data. An account can
  be deleted on request, which removes its D1 row.
- **Scope.** The rules above amend D-12 and D-25 for the gamemaster role only.
  Room, player, and scoring rules are unchanged.

Consequences: H3 adds the D1 schema, the OAuth callback, invitation redemption,
and the session check.

Update 2026-12-19 (D-58): sign-in is GitHub only. The PSZLBit organization owns
a production and a development GitHub OAuth app. Administrators issue
invitations and delete accounts with scripts in `apps/worker/scripts`;
gamemasters can also delete their own account. Operations are described in
[`gamemaster-accounts.md`](../06-development/gamemaster-accounts.md). H5 adds the sign-in gate on the host page. Test
additions are listed in [`testing.md`](../06-development/testing.md).

Update 2026-12-19 (D-59): the Worker revokes the GitHub access token after
reading the identity, an invitation opened by an existing gamemaster is used
up, a new sign-in ends the browser's previous session, the sign-in routes
answer `GET` only, and sign-in and session routes are rate-limited per client
IP (60 per minute). The IP is used only by Cloudflare's rate limiter and is
not stored.

Update 2026-12-19 (D-61): the host page at `/` is the sign-in gate. Signed
out, it shows only "Sign in with GitHub"; signed in, it shows the
gamemaster's e-mail, Sign out, and Delete account (with a confirmation step,
calling `DELETE /api/account`).

Update 2026-12-19 (D-62): when the host page's room socket stays
unreachable, the page checks `/api/me`; the Worker answers a host upgrade
without a session with HTTP 401, which the browser sees only as a failed
socket. With the session gone, the page returns to the sign-in gate and keeps
the room for the tab.

## Open Items

- Cloudflare account owner and API token for CI (the team creates the account).
- Custom domain: optional, later; `*.workers.dev` is the default.
- D-14 (Proszkowska Drift input scheme) stays `TBD`; the first layout is the
  interim 2+2 button scheme and is not final.
- Second example game with a custom controller (H8) needs its own decision
  entry before implementation.

## Links

- [ADR-0007](adr-0007-typescript-cloudflare-pivot.md) — retrospective of the whole pivot to TypeScript and Cloudflare
- [`hosted-platform-plan.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/06-development/hosted-platform-plan.md) — phases and reuse map (Git history, D-71); the current design is in [`architecture.md`](../06-development/architecture.md)
- [`protocol.md`](../06-development/protocol.md) — wire contract (D-55)
- [ADR-0001](adr-0001-mvp-architecture.md), [ADR-0002](adr-0002-legacy-android-controller.md), [ADR-0003](adr-0003-session-lifecycle-and-recovery.md), [ADR-0005](adr-0005-phaser-game-client.md)
- Cloudflare docs: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limits](https://developers.cloudflare.com/durable-objects/platform/limits/)

## Amendment 2026-12-20: Ephemeral Player Names (D-65)

A player may give an optional display name when joining a room. It is kept only
in the room state (Durable Object), removed with the slot or the room, and never
written to D1 or logs. This amends D-25 for that one field. Rules:
[`protocol.md`](../06-development/protocol.md#player-names-d-65).
Implemented 2026-12-21, except for the game's scoreboard and results (#124).
