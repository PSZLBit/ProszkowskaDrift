# Players, Sessions, and Permissions

Status: Implemented
Last updated: 2026-12-23

A play session is a hosted room. A gamemaster signs in, creates the room, and
shows the game on a TV or monitor. Players join with their own phones by QR code
and have no accounts. The wire contract is in
[`protocol.md`](../06-development/protocol.md); decisions are D-49, D-54, D-56,
D-58, and D-65 ([ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md)).

## Roles

- `Gamemaster` (host) — an invited person who signs in with GitHub (D-54, D-58),
  opens the host page, creates the room, and runs it from their browser. Picks
  the game, starts, pauses, resumes, resets, and ends rounds, kicks slots, and
  ends the room. The gamemaster does not play on the same device.
- `Player` — one person with their own phone, holding one slot (`P1`–`P8`, up to
  the game's `maxPlayers`). Can send input for their slot, see their own
  feedback, and leave. A player cannot start, pause, reset, or kick.
- `Spectator` — watches the big screen. No controller, no interaction, no data.

## Permission Matrix

| Action | Player | Gamemaster |
|--------|:------:|:----------:|
| Join and reclaim own slot | yes (player token) | n/a |
| Send input for own slot | yes (while playing) | no |
| View task, score, round time | own feedback only | all slots on the screen |
| Create a room | no | yes (signed in) |
| Select the game (between rounds) | no | yes |
| Start / pause / resume / reset / end round | no | yes |
| Kick a slot | no | yes |
| End the room | no | yes |

Every privileged action is enforced by the Worker and the room Durable Object.
Controller UI visibility is never used as authorization.

## Joining Model

- The host page shows a QR code for `/j/<code>`. A player scans it, or types the
  5-character code, in Android Chrome or iOS Safari.
- The phone stores a random player token in `localStorage`. The room keeps only
  its hash and maps it to a slot. The token is not a name, account, or personal
  profile.
- On reconnect, the phone sends the same token and reclaims its slot. The
  gamemaster can kick a slot, which blocks that token for the rest of the room.
- A phone that joins while no slot is free is refused with `room_full` and shown
  a "room full" state.
- The join screen asks for an optional ephemeral name (at most 12 characters).
  Without one, the player is shown by slot label only. The name lives only in
  room state, as long as the slot, and is shown on the lobby seat and in the
  phone's header (D-65).

## Room and Round Data

- Room: slots, optional player names (D-65), hashed player tokens, hashed host token, connection handles,
  round phase, and game id. It is stored in Durable Object storage and deleted
  when the room ends.
- Game: map state, car state, tasks, timers, collision counts, and scores, in the
  gamemaster's browser.
- Optional event scores are anonymous and transient; no names, photos, or
  persistent history (D-25).
- The only stored personal data is the gamemaster account in D1: GitHub user ID
  and e-mail address (D-54). A gamemaster can delete it with `DELETE /api/account`.
- Logs must not contain personal data. Tokens are never logged in full.

## Disconnect and Reconnect

- A phone disconnect stops that player's car immediately. The slot remains
  reserved for the room, unless the host changes to a game that has no room for
  the away player (D-72).
- When a player is removed, the players behind them move up between rounds, so
  P2 becomes P1 (D-72). The phone and the screen show the new slot and colour.
- The phone reconnects automatically with capped backoff, sends its token, and
  resumes control of its slot. If the round is still running, control
  resumes; if not, the player waits for the next round.
- If all phones disconnect, the round pauses after a 10 s grace period. The
  gamemaster can resume, reset, or end the room.
- Late join is allowed between rounds only. A new player starts the next round
  with zero score.
- If the host page reloads, it resumes the room with its host token from
  `sessionStorage` within a 60 s grace. After the grace period the room ends and
  phones see `host_gone`.
- An empty room ends after 5 minutes; a room without a round start ends after
  2 hours.
- Host pause freezes the timer, input, and scoring. Resume continues at once; a
  countdown before it is MVP work. Host reset abandons the round and returns to `Ready`.

## Host Controls

The host page offers buttons for start, pause or resume, reset, end, kick, game
selection, fullscreen, and leave room. There are no host keyboard shortcuts
(D-63). `F12` starts a debug round only while nobody is connected.

## Authorization and Privacy Boundaries

- The room validates the sender's token, slot, round phase, input ranges, and
  rate. Input from an unassigned or kicked slot is rejected.
- The host socket requires the gamemaster session cookie and a same-origin
  `Origin` header at the upgrade (D-58).
- The game accepts input only from the room, never directly from phones.
- Phones receive only their own feedback and public round state. Do not leak
  other players' private task assignments.
- No player accounts, no dates of birth, no persistent player profiles, no photos.
- Room data is discarded at room end. If an anonymous event score is shown, it
  must not be linkable to a person.

## Room End

The gamemaster ends the room, or it expires. The room tells phones the room is
over, closes the sockets, and deletes all stored state. Phones return to the join
screen.
