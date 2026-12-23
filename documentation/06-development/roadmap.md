# Delivery Roadmap

Status: Decided
Last updated: 2026-12-23

The project delivered a local MVP first (Go server, Godot game, Android tablets;
festival date 2026-11-24, confirmed with the organizers on 2026-10-21), then
turned into a hosted multi-game platform (D-49, 2026-12-15). The local system was
retired at the cutover (H8, D-67). This roadmap tracks the platform. The history
of the local MVP is in [`sprint-reviews.md`](sprint-reviews.md), and the reasons
for the change are in
[ADR-0007](../05-architecture-decisions/adr-0007-typescript-cloudflare-pivot.md).

## Scope Tiers

| Tier | Goal | Must work |
|------|------|-----------|
| Minimum Festival Demo (MFD) | A visitor can play one short round | Phones join, 4 cars move, one parking task, score, results, reconnect, runbook |
| MVP | Complete first playable game | 5 tasks, precision/collision scoring, 3-minute rounds, attract/results, auto-reconnect, stable 4-player rehearsal |
| Post-MVP | Extra value | Racing, drift, extra task types, richer art/audio, anonymous leaderboard |

Cut scope by moving items to Post-MVP, not by extending the MVP.

The tiers are for Proszkowska Drift. The MFD rules are implemented on the hosted
platform; the MVP is not (see
[`game-design.md`](../02-game-domain/game-design.md#implementation-state-2026-12-22)).
Super Bash Folds and Army Rush are outside the tiers and playable.

## Hosted Platform Phases

The stack and trust boundary are in [`architecture.md`](architecture.md). Each
phase was its own issue and pull request.

| Phase | Content | Status |
|-------|---------|--------|
| H0 | ADR-0006, decisions D-49 to D-52, plan, protocol draft | Done |
| H1 | Workspaces, `packages/protocol` (D-55) | Done |
| H2 | `packages/room-core` (D-56) | Done |
| H3 | `apps/worker`, Room Durable Object, D1, GitHub sign-in (D-57 to D-59) | Done |
| H4 | `apps/controller`, `packages/sdk` (D-60) | Done |
| H5 | `apps/host` (D-61, D-62) | Done |
| H6 | Proszkowska Drift as a hosted game module (D-63) | Done |
| H7 | Pre-deploy review and Workers Builds settings (D-64); real-phone measurements | Deployed; no measurements recorded |
| H8 | Cutover: local stack removed, docs rewritten (D-67) | Done |

## Next

Work with an open issue:

- Confirm on CI that the full-round end-to-end test is stable after its fix
  (#143), then make the Platform job required.
- Pads: check the new gamepad layout of Super Bash Folds on real phones (#139,
  D-73) and forward above reverse in Proszkowska Drift (#142, D-74).
- Army Rush: closer-looking battles (#141).
- Super Bash Folds: find out why some fighters load slowly (#140).
- Host the purchased art of Proszkowska Drift (#129).

Work without an open issue; create one before starting:

- Record latency, frame rate, and requests per hour from real phones (D-23, D-64).
- Playtest the pads on real phones and decide D-14.
- Player names in the Proszkowska Drift scoreboard and results (D-65), and the Me
  page and invitation landing page (D-66).
- Decide whether the MVP of Proszkowska Drift (five tasks, 24 spots, countdown,
  attract mode) is still the goal.

Post-MVP game features stay out of scope: racing, drift, extra task types (D-26).

## Epics

### E1 — Platform (TypeScript, Cloudflare)

- Worker, Room Durable Object, protocol and room logic.
- Gamemaster accounts, invitations, and rate limits.
- Deployment through Workers Builds; free-plan quota monitoring.

### E2 — Controller and Host Pages

- Layout renderer, custom controller modules, reconnect, wake lock.
- Host lobby, QR code, kick, round controls, resume.
- Visual identity (D-66).

### E3 — Games

- Proszkowska Drift: map, cars, tasks, parking detection, scoring, HUD,
  results; controller feedback.
- Super Bash Folds, the second game, with its own controller (D-68, #109).
- Army Rush, the third game: gates and a battle for two armies (D-70, #135).
- Art assets and hosting.

### E4 — Event Operations

- Gamemaster setup, network checks, recovery, and runbook
  ([`festival-operations.md`](festival-operations.md)).
- Rehearsal with real phones.

### E5 — Process and Documentation

- Decision log and ADRs maintained.
- DoR/DoD and templates, weekly demo and retro notes.
- AI-assistance disclosure in PRs.

## Risks

| Risk | Likelihood | Impact | Mitigation | Owner |
|------|------------|--------|------------|-------|
| Free-plan Durable Object quota is spent during an event | Medium | High | Send-on-change input, ping auto-response; measure before an event; Workers Paid fallback (D-64) | Backend |
| Input latency over the internet exceeds 100 ms | Medium | High | Measure on real phones; WebRTC data channel behind the `Transport` interface needs a new decision | Backend |
| Venue network blocks WebSockets or is unstable | Medium | High | Test before the event; phone hotspot fallback | Ops |
| The web game shows placeholder art instead of the purchased tileset | High | Medium | Host the assets (#129); the licence forbids redistribution | Game |
| Scope creep (racing, drift, extra quests) | High | High | Scope tiers; Post-MVP list; PM gate | PM |
| Personal data leaks into scores/logs | Low | High | No player names in logs or D1; random tokens; truncate logs; clear between groups | PM/Backend |
| iOS Safari lacks wake lock, vibration, or orientation lock for some versions | Medium | Medium | The controller works without them; check on real phones | Controller |
| A merge with red CI goes live, because Workers Builds does not wait for it | Medium | High | Check CI before merging; make the Platform job required once the #143 fix has proved stable on CI | Backend |
| AI-generated code quality | Medium | Medium | Review, tests, reproduce, no blind merges | Team |

## Dependencies and Gates

- Any change to stack, transport, or game rules requires a new decision/ADR.
- A new game package needs a manifest that passes `packages/protocol` validation
  and its own screen module (D-51).
