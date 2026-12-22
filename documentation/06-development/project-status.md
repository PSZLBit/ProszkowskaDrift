# Project Status

Status: Implemented
Last updated: 2026-12-22

The state of the project on 2026-12-22, checked against the code on `main`
(`741cc1c`). Update this page when a feature lands, a check is recorded, or an
item below is closed.

## In Short

- The hosted platform works end to end: a gamemaster signs in, creates a room,
  players join with their phones by QR code, and they play one of three games.
- It is deployed on Cloudflare; every merge to `main` goes live.
- Nothing is recorded about latency, frame rate, or the free quota on real
  devices, so the targets in D-23 are unproven.
- Proszkowska Drift has the small demo rules (one parking task per round) and
  placeholder art. Its full MVP is not built.
- The local system (Go server, Godot game, Android tablets) is gone. Why:
  [ADR-0007](../05-architecture-decisions/adr-0007-typescript-cloudflare-pivot.md).

## Platform

| Part | Location | State |
|---|---|---|
| Rooms, slots, input validation, reconnect, timers | `apps/worker`, `packages/room-core` | Works |
| Gamemaster sign-in with GitHub, invitations, account deletion | `apps/worker` | Works; invitations are issued with a script |
| Host page: lobby, QR code, players, kick, round controls | `apps/host` | Works |
| Phone controller: join, optional name, pad, reconnect, vibration | `apps/controller` | Works |
| Protocol version 2 | `packages/protocol` | Final (D-55) |
| Look and design tokens (D-66) | `packages/theme` | Works |
| Me page (`/me`) and invitation landing page (D-66) | — | Not built; #126 is closed |

## Games

| Game | Players | State | Missing |
|---|---|---|---|
| [Proszkowska Drift](../02-game-domain/game-design.md) | 1–4 | Playable: one parking task, 180 s round, score, results | Purchased art (#129), player names on the scoreboard (#124 is closed), the MVP rules |
| [Super Bash Folds](../02-game-domain/super-bash-folds.md) | 1–2 | Playable, with a CPU opponent for one player | Some fighters load slowly (#140) |
| [Army Rush](../02-game-domain/army-rush.md) | 1–2 | Playable, with a CPU opponent for one player | Sound; closer-looking battles (#141) |

All three phone pads are interim until D-14 is decided by a playtest.

## Tests and Deployment

- `npm run typecheck`, `npm run build`, `npm test`, and `npm run test:e2e` run on
  pull requests and on `main`.
- The last two Platform runs on `main` (2026-12-21 and 2026-12-22) failed in the
  full-round end-to-end test of Proszkowska Drift, at two different waits. It is
  treated as flaky (#143).
- Workers Builds deploys `main` without waiting for that result, and the ruleset
  on `main` does not require green CI or an approval
  ([`workflow.md`](workflow.md#git-and-pull-requests)).

## Not Verified

The checks are in [`testing.md`](testing.md#hosted-acceptance-checks-h7).

| Topic | What is known |
|---|---|
| Input-to-visible latency ≤100 ms, 60 FPS (D-23) | #108 was closed as done manually; no figures are recorded |
| Free quota during an event | Estimate only: about 5.5 hours a day for four players |
| Real Android phones and iPhones | No recorded run of M-H4-PHONES, M-NAMES, M-H8-BASH, or M-RUSH |
| Event setup in under 15 minutes, 30-minute rehearsal | No recorded rehearsal on the hosted platform |

## Open Decisions

- Controller input scheme (D-14).
- Where the purchased art is stored and served (#129).
- Whether the MVP of Proszkowska Drift is still the goal.
- Whether players move to lower slots when the host picks a smaller game (#138).

Owners and next steps are in the
[decision log](../05-architecture-decisions/decision-log.md#open-tbd-and-validation-items);
the order of work is in the [roadmap](roadmap.md#next).
