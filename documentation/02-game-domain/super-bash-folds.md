# Super Bash Folds

Status: Implemented
Last updated: 2026-12-21

The second hosted game (D-68, issue #109): a platform fighter in which two
players knock each other off a stage. It is an existing open-source game
(<https://github.com/blancmathis/Super_Bash_Folds>, code MIT, assets CC0-1.0),
connected to the platform as `games/super-bash-folds`.

## Round

A round has four steps. The room accepts phone input only while `playing`, so
the first three all run in that phase.

1. **Fighter select** on the TV: each player moves a cursor over the 14 fighters
   with the stick, locks in with Attack, and goes back with Special. Two players
   cannot take the same fighter. After 30 seconds everyone is locked in. The last
   choice is remembered for the next round.
2. **Loading** of the two fighters' animations (a few megabytes). When the stage
   or a frequently used animation does not load, the round stops and the room
   goes back to ready; the next round requests the files again.
3. **Fight:** three lives each, three minutes, items on. The higher the damage
   percentage, the further a hit throws a fighter. With equal lives when the time
   is up, sudden death decides. `?roundSeconds=` on the host page changes the
   length (5–600), as in Proszkowska Drift.
4. **Results:** the winner and the knockouts, phase `results`.

## Players

- One or two players (`maxPlayers` 2). The engine is written for exactly two
  fighters, so more players would mean rewriting it.
- A single player fights the CPU.
- With more than two seats taken, the host must remove players from slots 3 and
  up before switching from a four-player game (`protocol.md`, Room Lifecycle).
- Disconnect: the fighter stands still and the slot is reserved (D-24). The
  phone gets its fighter back when it reconnects.
- Remove (kick): the CPU takes the fighter over, so the other player can finish.
  The removed player's name leaves the TV at once (D-65).
- Joining during a round: the player waits for the next one.
- A host page reload ends the round and puts the room back to ready (D-63).

## Phone Pad

A custom controller module (`src/controller.ts`), the first on the platform
(D-51). It is an interim scheme: D-14 stays open until it is playtested on real
phones.

The phone is held sideways (D-69): the stick is on the left half and the buttons
are on the right half, Jump and Attack in the lower row and Shield, Grab, and
Special above them. A phone held upright shows "Turn your phone to landscape".

| Input | Key | Use |
|---|---|---|
| Stick, starting where the left thumb lands | axes `stick.x`, `stick.y` | Move; up and down also aim attacks |
| Attack | `attack` | Attack; pushing the stick at the same moment makes a strong one |
| Special | `special` | One special move per direction |
| Jump | `jump` | Jump, again in the air for a double jump |
| Shield | `shield` | Block; with the stick, roll or dodge |
| Grab | `grab` | Grab, then a direction throws |

A press lasts at least 50 ms and the gap before the next press at least 40 ms,
both longer than the 34 ms send interval, so quick and repeated taps are sent. The game sends the pad `status` and `vibrate` in the layout
feedback format (`protocol.md`). A pad that loads during a round asks for its
status with a `custom` message, because a status sent right after the join can
arrive before the pad has loaded.

## Code

- `src/engine/`: the vendored engine, renderer, audio, and CPU player. Local
  changes are listed in its `README.md`.
- `src/host/`: room session, fighter select, and phone input, without the DOM.
- `src/view/`, `src/screen.ts`: the TV screen.
- `src/pad/`, `src/controller.ts`: the phone pad.
- `assets/`: art and sound with their licence records (`CREDITS.md`). Unlike the
  purchased art of D-34 they are committed. Only the two picked fighters are
  downloaded for a match.

## Open

- Playtest the pad and measure latency on real phones (M-H8-BASH in
  [`testing.md`](../06-development/testing.md)).
- The room and the phone show "Go!" and "running" during the fighter select,
  because the select is part of `playing`.
