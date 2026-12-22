# Game Domain Overview

Status: Decided
Last updated: 2026-12-22

This file covers the first game, Proszkowska Drift. The other two are in
[`super-bash-folds.md`](super-bash-folds.md) and [`army-rush.md`](army-rush.md).

## Concept

Proszkowska Drift is a top-down 2D parking time attack. Players drive around a
fixed parking lot, receive a sequence of target spots, and score points for
completing each task quickly, precisely, and without hitting the environment.
Players compete independently on the same visible map; there are no car-to-car
collisions. The detailed rules and tuning values live in
`02-game-domain/game-design.md` (D-19).

The MVP deliberately contains one core task: park in the assigned spot. Parking
task variants are expressed through spot shape, tightness, and required facing,
not through separate game systems. Drift and racing are post-MVP.

Today each player gets one task on a four-spot map (the MFD baseline, D-38). What
is built and what is still a design is listed in
[`game-design.md`](game-design.md#implementation-state-2026-12-22).

## System Shape (Decided)

Parts of the hosted platform in one monorepo (D-49 to D-51; see
`06-development/architecture.md`):

- `apps/controller` — the phone controller shell. Sends input and shows the
  phase and a status line from the game. No game rendering.
- `apps/worker` — the Cloudflare Worker and the room Durable Object. Own rooms,
  player slots, input validation, reconnects, and host commands.
- `apps/host` and `games/proszkowska-drift` — the host page in the gamemaster's
  browser and the Phaser game module it loads. The game owns the simulation,
  collisions, parking detection, scoring, and HUD.
- `Display / Screen` — the TV or monitor showing the host page: the game, scores,
  and results.

The room is authoritative for who may send input and for session actions; the
game is the trusted simulation and scoring module of its own room. The boundary
is a WebSocket JSON protocol documented in `06-development/protocol.md`.

## Session Lifecycle (Decided)

1. `Room created` — the signed-in gamemaster opens the host page and creates a
   room; the page shows the QR code.
2. `Attract` — the lobby is shown. An animated attract mode is MVP work.
3. `Ready` — phones join by QR code, register their player tokens, and receive
   slots and colors. The host sees the connected player count.
4. `Countdown` — a 3–2–1 countdown. MVP work: today the round starts at once.
5. `Playing` — three-minute round. Inputs are validated and forwarded to the
   game; the game simulates, scores, and renders.
6. `Results` — scores, winner, and per-player task summary, until the host goes
   on. The automatic return after about 15 seconds is MVP work.
7. `Next round or end` — host starts the next round or ends the room.

State transitions must be explicit in code. No silent transitions.

## Edge Cases (Decided)

- A phone disconnects mid-round: its car stops, the controller shows
  "Reconnecting", and the same slot can be reclaimed automatically. If it
  reconnects during the round, control resumes.
- All phones disconnect: the round pauses after a short grace period and the
  host can resume or reset.
- Late join: allowed between rounds; not in the middle of a running round.
- Host page reload: the page resumes its room with the host token within a 60 s
  grace; after that the room ends and the current round is lost.
- Host pause/resume/reset is always explicit and shown on the display.
- A player who finishes all tasks waits for the round to end; the display shows
  a finished state.

Detailed reconnect and host rules are in D-24, `06-development/protocol.md`,
and `03-players-sessions/roles-sessions.md`.

## Real-Time Constraints (Decided)

- Display: target 60 FPS.
- Controller input: at most 30 Hz while a round is active, sent on change with a
  4 Hz keepalive.
- Target input-to-visible-response latency: at most 100 ms over the internet.
- Transport: WebSocket + JSON for MVP. Binary encoding is a post-MVP
  optimisation if measurements require it (D-23, D-52).
- No client-side prediction in MVP. The game applies the latest validated input
  every frame; the controller does not simulate the car.

Numbers are targets, not measured guarantees. H7 measures
them on real phones, the laptop, and the TV. If the target is not reachable,
record a new decision before changing the architecture.
