# Vision and Scope

Status: Decided
Last updated: 2026-12-22

## Vision

Proszkowska Drift (working title) is the first game of a hosted multi-game party
platform (D-49). A gamemaster opens a web page that is the game screen on a TV or
monitor and shows a QR code. Players join with their own phones and get a
controller made for the chosen game. Proszkowska Drift is a short time attack:
players drive around a stylized campus parking lot on Proszkowska Street,
complete a sequence of parking tasks, and earn points for speed, precision, and
clean driving.

The platform is built by a student team for events such as a science-club
festival stand. It must be easy to understand in seconds, playable in short
rounds, and readable to spectators. Players need no app and no account; the
gamemaster signs in with an invitation (D-54).

## Context

- The platform runs on Cloudflare Workers + Durable Objects (D-50) and needs
  internet access for the gamemaster and the players.
- The gamemaster's browser, connected to a TV or monitor, renders and simulates
  the game. The display shows the whole map at once.
- Phones are controllers only. They send input and show simple feedback; they do
  not render the game.
- The stack is TypeScript throughout: Worker and Durable Object, Preact shells,
  Phaser 3 games ([ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md)).
  The earlier local system (Go server, Godot, Android tablets) was retired at the
  cutover (D-67).
- No player accounts, no personal profiles. Room data is transient.
- "Drift" and a racing mode are working-title ideas. They are post-MVP and must
  not delay the parking core (`02-game-domain/game-design.md`).

The platform has three games today: Proszkowska Drift, Super Bash Folds (D-68),
and Army Rush (D-70). The scope and success criteria below are about the first.

## MVP Scope

The hosted game implements the smaller Minimum Festival Demo. Items marked *(not
yet)* are missing; the exact state is in
[`game-design.md`](../02-game-domain/game-design.md#implementation-state-2026-12-22).

- One fixed, stylized top-down map based on the campus parking area on
  Proszkowska Street.
- 1–4 players per room, one phone per player. Players complete tasks
  independently and can see each other on the shared map.
- Three-minute rounds with a shared timer. Each player receives a sequence of
  five parking tasks *(not yet: one task per round)*.
- Arcade car movement with collisions against the static environment only. Cars
  do not collide with each other.
- Scoring for task completion time, parking precision, and collisions. Results
  screen after every round.
- Phones show controls, current task, score, and connection state; round time
  *(not yet)*.
- The room owns slots, input validation, reconnects, and host commands.
- The gamemaster can start, pause, resume, reset, and end a round, and can kick a
  slot.
- Phones join by QR code or room code and reclaim their slot after a reconnect.
- Attract mode between rounds *(not yet: the lobby is shown)* and a simple
  results screen.
- A festival runbook: gamemaster laptop, display, internet, phones, failure
  recovery.

## Success Criteria

- `Minimum Festival Demo` (MFD): four phones join, four cars move on the shared
  map, one parking task works, scores are visible, reconnect works, and setup
  takes under 15 minutes.
- `MVP`: five tasks per player, precision scoring, three-minute rounds, results,
  attract mode, automatic reconnects, and a stable 30-minute rehearsal with four
  players.
- Process: weekly demo, documented decisions, reviewed pull requests, CI green,
  and focused tests for game rules and networking.
- Performance target: 60 FPS display, input at most 30 Hz, and no more than
  100 ms from input to visible response (D-23), over the internet on real phones.
  No measurement is recorded yet.

## Non-Goals for MVP

- Player accounts, persistent profiles, personal data beyond the gamemaster
  account (D-54); player names are optional and ephemeral (D-65).
- Native mobile apps and local-network-only play.
- 3D graphics, realistic vehicle physics, drifting as a core mechanic.
- Car-to-car collisions or PvP collisions.
- Map editor, multiple maps, user-generated content.
- Racing mode, extra quest types, delivery mechanics, police/chase mechanics.
- High-fidelity art, music production.
- Public leaderboards with names or photos.

## Open Questions

- Whether the MVP is still the goal after the pivot to a platform with several
  games.
- Controller input scheme (D-14) — decide by playtesting on real phones.
- MVP map expansion beyond the MFD baseline (the MFD four-spot layout is
  Decided in D-38), and the full obstacle placement.
- Final scoring and round-length tuning after playtests; the initial values are
  Decided in D-38.
- Where the game's art assets are hosted; the hosted game shows placeholders
  until then (#129).
- Whether to show anonymous best scores for the event (D-25 allows only
  anonymous, transient scores).
