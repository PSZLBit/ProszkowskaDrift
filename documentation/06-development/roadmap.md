# Delivery Roadmap

Status: Decided
Last updated: 2026-12-21

The project delivered a local MVP first (Go server, Godot game, Android tablets;
festival date 2026-11-24, confirmed with the organizers on 2026-10-21), then
turned into a hosted multi-game platform (D-49, 2026-12-15). The local system was
retired at the cutover (H8, D-67). This roadmap keeps the history short and
tracks the platform. Sprint reviews of the first phase are in
[`sprint-reviews.md`](sprint-reviews.md).

## Scope Tiers

| Tier | Goal | Must work |
|------|------|-----------|
| Minimum Festival Demo (MFD) | A visitor can play one short round | Phones join, 4 cars move, one parking task, score, results, reconnect, runbook |
| MVP | Complete first playable game | 5 tasks, precision/collision scoring, 3-minute rounds, attract/results, auto-reconnect, stable 4-player rehearsal |
| Post-MVP | Extra value | Racing, drift, extra task types, richer art/audio, anonymous leaderboard |

Cut scope by moving items to Post-MVP, not by extending the MVP.

## Hosted Platform Phases

The plan, stack, and trust boundary are in
[`hosted-platform-plan.md`](hosted-platform-plan.md). Each phase was its own
issue and pull request.

| Phase | Content | Status |
|-------|---------|--------|
| H0 | ADR-0006, decisions D-49 to D-52, plan, protocol draft | Done |
| H1 | Workspaces, `packages/protocol` (D-55) | Done |
| H2 | `packages/room-core` (D-56) | Done |
| H3 | `apps/worker`, Room Durable Object, D1, GitHub sign-in (D-57 to D-59) | Done |
| H4 | `apps/controller`, `packages/sdk` (D-60) | Done |
| H5 | `apps/host` (D-61, D-62) | Done |
| H6 | Proszkowska Drift as a hosted game module (D-63) | Done |
| H7 | Pre-deploy review and Workers Builds settings (D-64); real-phone measurements | Review done; measurements pending |
| H8 | Cutover: local stack removed, docs rewritten (D-67) | Done in this change |

## Next

- Measure input-to-visible latency, frame rate, and requests per hour on real
  phones and the gamemaster laptop; record them in `testing.md` (D-23, D-64).
- Host the game's art assets so the web game stops using placeholders (issue
  filed at the cutover; see the decision log).
- Player names in the game's scoreboard and results (D-65, #124), and the Me page and invitation landing page (D-66, #126).
- Playtest the Super Bash Folds pad on real phones (D-14, D-68).
- Playtest Army Rush on real phones and a TV (D-14, D-70, M-RUSH).
- Post-MVP game features: racing, drift, extra task types (D-26).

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
| Free-plan Durable Object quota is spent during an event | Medium | High | Send-on-change input, ping auto-response; measure in H7; Workers Paid fallback (D-64) | Backend |
| Input latency over the internet exceeds 100 ms | Medium | High | Measure on real phones; WebRTC data channel behind the `Transport` interface needs a new decision | Backend |
| Venue network blocks WebSockets or is unstable | Medium | High | Test before the event; phone hotspot fallback | Ops |
| The web game shows placeholder art instead of the purchased tileset | High | Medium | Host the assets (separate issue); the licence forbids redistribution | Game |
| Scope creep (racing, drift, extra quests) | High | High | Scope tiers; Post-MVP list; PM gate | PM |
| Personal data leaks into scores/logs | Low | High | No player names in logs or D1; random tokens; truncate logs; clear between groups | PM/Backend |
| iOS Safari lacks wake lock, vibration, or orientation lock for some versions | Medium | Medium | The controller works without them; check on real phones | Controller |
| AI-generated code quality | Medium | Medium | Review, tests, reproduce, no blind merges | Team |

## Dependencies and Gates

- Any change to stack, transport, or game rules requires a new decision/ADR.
- A new game package needs a manifest that passes `packages/protocol` validation
  and its own screen module (D-51).

## History: the Local MVP

Sprint 0 started on 2026-10-19 with spikes for the Android tablet controller,
the Go server, and the Godot game (M0). Sprint 1 delivered only the game
scaffold, so D-33 re-baselined delivery to a single-tablet slice (Sprint 2), a
four-player Minimum Festival Demo (Sprint 3), and festival readiness (Sprint 4,
checkpoint 2026-11-18). The first Phaser client (D-43) and then the hosted
platform (D-49) replaced that stack. The detailed reviews are in
[`sprint-reviews.md`](sprint-reviews.md).
