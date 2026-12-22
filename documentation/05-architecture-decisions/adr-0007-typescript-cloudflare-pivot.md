# ADR-0007: Pivot to TypeScript and Cloudflare

Status: Implemented
Last updated: 2026-12-22
Date: 2026-12-22 (records decisions made 2026-12-09 to 2026-12-21)
Owner: Brzana

This ADR is a retrospective. It makes no new decision. It joins two decisions
that were recorded separately, [ADR-0005](adr-0005-phaser-game-client.md)
(Phaser and TypeScript for the game) and
[ADR-0006](adr-0006-hosted-web-platform.md) (hosted platform on Cloudflare), and
explains how together they replaced the whole stack of
[ADR-0001](adr-0001-mvp-architecture.md). It was reconstructed from the decision
log, the ADRs, the Git history, and the pull requests. ADR-0006 stays the
authority for the platform design.

## Context

Until December 2026 the system was local and used three languages (D-22):

| Part | Before | After |
|------|--------|-------|
| Backend | Go server on a laptop | TypeScript Worker and `Room` Durable Object on Cloudflare |
| Game | Godot 4, GDScript | Phaser 3, TypeScript, in the gamemaster's browser |
| Controller | Kotlin app on four Android 4.4.2 tablets | TypeScript web page on the players' phones |
| Network | Local network, no internet | Internet only |

ADR-0001 had considered a Node/TypeScript server with a browser game (its
option 3) and rejected it for two reasons: the game needed a reliable local
rendering and physics loop, and the tablets needed a native Android app anyway,
so TypeScript would not have reduced the number of runtimes. Internet hosting
was an explicit non-goal
([`tech-stack-options.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/05-architecture-decisions/tech-stack-options.md#5-hosting--distribution--display-pc-d-01), Git history).

Both reasons stopped applying in December, one at a time.

## How the Pivot Happened

| Date | Step | Evidence |
|------|------|----------|
| 2026-12-09 | D-43: the game moves from Godot to Phaser 3 + TypeScript. Go and Kotlin stay. D-44 waives the spike. | `d97a3c8`, `5f4e6c7`, `31f915a` |
| 2026-12-09 to 2026-12-11 | The game logic, connection, car model, and HUD are ported (P2 to P6) next to the working Godot client. | PR [#92](https://github.com/PSZLBit/ProszkowskaDrift/pull/92) |
| 2026-12-15 | D-49 to D-52: hosted platform, Cloudflare backend in TypeScript, phones instead of tablets, protocol v2. | `273a9ab`; merged 2026-12-19 in PR [#99](https://github.com/PSZLBit/ProszkowskaDrift/pull/99) |
| 2026-12-19 | The Go session and validation logic is ported to `packages/room-core`; the Worker, phone controller, and host page follow; the Phaser game becomes a hosted module and its local client is removed (H1 to H6). | PRs [#114](https://github.com/PSZLBit/ProszkowskaDrift/pull/114) to [#121](https://github.com/PSZLBit/ProszkowskaDrift/pull/121) |
| 2026-12-21 | D-67: the Go, Godot, and Kotlin code and their CI jobs are removed (H8). | `f7ac88a`, PR [#130](https://github.com/PSZLBit/ProszkowskaDrift/pull/130) |

The commit `273a9ab` calls the platform decisions D-47 to D-50. They were
renumbered to D-49 to D-52 before the merge.

A single language was a result, not the starting goal. D-43 planned for Go,
TypeScript, and Kotlin to stay side by side. Six days later the hosted product
shape removed the other two: Workers do not run Go, and the old tablets cannot
load a hosted HTTPS controller (ADR-0006).

## Options Considered

The options below are the ones the records show for the stack as a whole.
ADR-0005 compares game engines and ADR-0006 compares hosting in detail.

1. **Keep the local system and change only the game to Phaser.** This was the
   plan from 2026-12-09 to 2026-12-15. *Pros:* smallest change; works without
   internet. *Cons:* three languages remain; players still need the four
   prepared tablets, a laptop server, and a router.
2. **Host the Go server on a VM, with TypeScript front ends.** *Pros:* keeps the
   tested Go code. *Cons:* the team runs the OS, TLS, restarts, and monitoring;
   a free VM needs a payment card, and a paid one is not free.
3. **TypeScript everywhere, on Cloudflare Workers and Durable Objects
   (selected).** *Pros:* free, no server to administer, one isolated object per
   room, one language and one protocol package for all parts. *Cons:* the Go
   server has to be ported; the platform depends on Cloudflare, its daily free
   quota, and an internet connection.

## Decision

The platform is written in TypeScript only and runs on Cloudflare Workers and
Durable Objects. The reasons on record are:

- **Development speed with AI assistance (D-43).** Strict types, Vitest, Vite
  builds, and Playwright give a check loop that runs without an editor. GDScript
  had weaker static checks and an editor import step.
- **Product shape (D-49).** Players join with their own phones by QR code, and
  the gamemaster needs only a browser.
- **Cost and operations (D-50).** Hosting had to be free, with no server to
  maintain. Cloudflare met this, and it requires a TypeScript backend here.

The game still simulates and scores, and the room still owns sessions and input
validation. That boundary from D-22 survived the pivot; only where each side
runs has changed.

## Consequences

### Gained

- One toolchain: root npm workspaces, one strict TypeScript setup, one test
  runner. `packages/protocol` is shared by the Worker, host page, and phones, so
  the message contract is no longer written once per language.
- New games are packages in `games/<id>` and need no backend code (D-51). Super
  Bash Folds (D-68) and Army Rush (D-70) were added on the day of the cutover.

### Given up

- **Offline play.** Events without internet are not supported.
- **Working code.** The cutover removed about 13,400 lines of Go, GDScript, and
  Kotlin, tests included. It stays in Git before `f7ac88a`.
- **Purchased art.** The hosted game uses placeholders until #129 is decided.
- **Independence from a provider.** Rooms rely on Durable Objects, WebSocket
  hibernation, and alarms; accounts rely on D1. `packages/room-core` is a pure
  reducer without Cloudflare APIs (D-56), so the room rules could move, but
  `apps/worker` would have to be rewritten.

### Accepted without proof

The pivot skipped or postponed its own checks. These points are open:

- The Phaser spike was waived (D-44), and the parity gate against Godot (P7)
  that replaced it never ran, because D-63 and D-67 superseded it.
- ≤100 ms input-to-visible response and 60 FPS (D-23) are not measured on real
  phones over the internet. No measurement of the local system is recorded either
  (#14 was closed as not needed), so there is no baseline to compare with.
- Real use of the free quota is not measured. The estimate is about 5.5 hours of
  four-player play per day at a constant 25 Hz.
- ADR-0005 asked the team to confirm its TypeScript experience. No confirmation
  is recorded.

The device checks are listed in
[`testing.md`](../06-development/testing.md#hosted-acceptance-checks-h7).

### When to revisit

- Latency misses D-23: consider a WebRTC data channel between phone and host.
- The free quota is too small for an event: move to Workers Paid (D-50).
- An event has no internet: a local mode needs a new decision.

Each of these needs a new dated decision-log entry.

## Links

- [ADR-0001](adr-0001-mvp-architecture.md), [ADR-0002](adr-0002-legacy-android-controller.md), [ADR-0005](adr-0005-phaser-game-client.md), [ADR-0006](adr-0006-hosted-web-platform.md)
- [Decision log](decision-log.md): D-22, D-43, D-44, D-49 to D-53, D-56, D-63, D-67
- [`hosted-platform-plan.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/06-development/hosted-platform-plan.md) — phases H0 to H8 and the reuse map (Git history, D-71)
- [`tech-stack-options.md`](https://github.com/PSZLBit/ProszkowskaDrift/blob/741cc1c/documentation/05-architecture-decisions/tech-stack-options.md) — the original comparison (Git history, D-71)
