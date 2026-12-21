# Army Rush

Status: Implemented
Last updated: 2026-12-21

The third hosted game (D-70, issue #135; the name is a working title). Two armies
run up the screen through gates that change their size, then fight in the middle.

## Screen

The TV is split by a black vertical line: player 1 runs on the left half, player
2 on the right half. Each half has three lanes side by side. Players know their
army by its slot colour, red or blue, which is also the colour of their phone.

## Round

One round is the best of three runs, about one to one and a half minutes. The
room accepts phone input only while `playing`, so everything before the final
results runs in that phase.

1. **Countdown**, 3 seconds. The first gates are already visible.
2. **Run**, 22 seconds. Each army starts with 10 soldiers in the middle lane and
   passes 8 rows of three gates.
3. **Battle**, 4 seconds. The black line disappears and the armies meet; losses
   start after the first second.
4. **Run result**, 3 seconds, then the next run. The first army with two wins
   takes the round, and the phase becomes `results`.

`?roundSeconds=` on the host page changes the length of one run (5–60 seconds).

## Gates

- `+N` and `−N` add and subtract, `×N` and `÷N` multiply and divide. Division
  rounds down. An army has at least 1 and at most 999 soldiers.
- The lane counts at the moment the army passes the row.
- Each run draws a new course. Kind, value, and lane are random: multipliers and
  divisors are 2 to 4, and the added and subtracted numbers are any whole numbers
  that fit the size an army can have by then.
- Both players get the same gates, mirrored at the black line, so the outcome
  depends on their choices.
- Every row has exactly one best gate for a player who has chosen best so far,
  and at least one harmful gate. The best gate is in the same lane at most twice
  in a row. The best possible army has 100 to 400 soldiers.

## Battle

- Strength is the number of soldiers times a random factor from 0.92 to 1.08,
  drawn for each army. The stronger army wins; equal strength is decided by a
  coin toss. There is no draw.
- An army that is more than about 17% larger always wins.
- The winner keeps `sqrt(winner² − loser²)` soldiers, counted in strength, at
  least 1 and at most its size. The loser keeps none.

## Players

- One or two players. A single player plays the CPU, which takes the best gate in
  about three rows out of four.
- Disconnect: the army keeps running in its lane and the slot is reserved. When
  all phones are gone the room pauses the round (D-24).
- Remove (kick): the CPU takes the army over, and the player's name leaves the TV
  (D-65).
- Joining during a round: the player waits for the next one.
- A host page reload ends the round and puts the room back to ready (D-63).

## Phone Pad

A declarative layout, held sideways: `left` under the left thumb and `right`
under the right thumb. One press moves the army one lane; holding does not
repeat. The scheme is interim until it is playtested on real phones (D-14).

The phone announces each run during its countdown, shows the number of soldiers
after each gate, buzzes briefly for a gain and longer for a loss, and shows the
result of each run and of the round.

## Code

- `games/army-rush/src/sim/`: gates, course, battle, CPU, and match, as pure
  logic with an injected random source and fixed 10 ms steps.
- `src/host/`: the room session, without the DOM.
- `src/view/`, `src/screen.ts`: the TV screen on Canvas 2D. Soldiers are drawn by
  code, at most 150 per army; the number shows the real size.

## Open

- Playtest on real phones and a TV (M-RUSH in
  [`testing.md`](../06-development/testing.md)).
- Sound is not part of the first version.
