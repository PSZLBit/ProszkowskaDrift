/**
 * Draws a random course (D-70). The generator follows a player who always takes
 * the best gate and sizes every number to that army. All gates keep the order
 * of army sizes, so taking the best gate of each row also gives the best end.
 */
import { applyGate, gateLabel, START_SOLDIERS, type Gate } from './gates';

export type Seat = 0 | 1;
export type Lane = 0 | 1 | 2;
export type Row = readonly [Gate, Gate, Gate];
export type Course = readonly Row[];
/** 0 (inclusive) to 1 (exclusive). */
export type Random = () => number;

export const ROWS = 8;
/** The size of the best possible army at the end of a course. */
export const BEST_MIN = 100;
export const BEST_MAX = 400;
/** Every later row can still grow the best army by at least this factor. */
const MIN_GROWTH = 1.1;

export function randomInt(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

export function createCourse(random: Random): Course {
  const target = randomInt(random, BEST_MIN, BEST_MAX);
  const rows: Row[] = [];
  const bestLanes: number[] = [];
  let soldiers = START_SOLDIERS;
  for (let row = 0; row < ROWS; row += 1) {
    const rowsAfter = ROWS - row - 1;
    const best = bestGate(random, soldiers, target, rowsAfter);
    const gates = [best];
    gates.push(random() < 0.65 ? decoyGate(random, soldiers, best) : harmfulGate(random, soldiers, gates));
    gates.push(harmfulGate(random, soldiers, gates));

    const repeated = bestLanes.at(-1) === bestLanes.at(-2) ? bestLanes.at(-1) : undefined;
    const lane = pick(random, [0, 1, 2].filter((candidate) => candidate !== repeated));
    const others = random() < 0.5 ? [gates[1]!, gates[2]!] : [gates[2]!, gates[1]!];
    others.splice(lane, 0, best);
    rows.push(others as unknown as Row);
    bestLanes.push(lane);
    soldiers = applyGate(soldiers, best);
  }
  return rows;
}

/** The best gate of a row; `limit` leaves the later rows room to grow. */
function bestGate(random: Random, soldiers: number, target: number, rowsAfter: number): Gate {
  const limit = Math.floor(target / MIN_GROWTH ** rowsAfter);
  const multipliers = [2, 3, 4].filter(
    (value) => soldiers * value <= limit && (rowsAfter > 0 || soldiers * value >= BEST_MIN),
  );
  if (multipliers.length > 0 && random() < 0.45) return { op: 'multiply', value: pick(random, multipliers) };
  if (rowsAfter === 0) return { op: 'add', value: Math.max(1, target - soldiers) };
  // Even growth to the target, varied from row to row.
  const growth = (target / soldiers) ** (1 / (rowsAfter + 1));
  const wanted = Math.round(soldiers * (growth - 1) * (0.6 + random()));
  // Sometimes a little more than doubling, so that ×2 beside it is a trap.
  const trap = random() < 0.35 ? soldiers + randomInt(random, 1, Math.ceil(soldiers * 0.4)) : 0;
  const value = trap > 0 && soldiers + trap <= limit ? trap : Math.min(wanted, limit - soldiers);
  return { op: 'add', value: Math.max(1, value) };
}

/** A gate that also helps, but less than the best one. */
function decoyGate(random: Random, soldiers: number, best: Gate): Gate {
  const gain = applyGate(soldiers, best) - soldiers;
  if (best.op === 'add' && gain > soldiers) return { op: 'multiply', value: 2 };
  if (gain < 2) return harmfulGate(random, soldiers, [best]);
  return { op: 'add', value: Math.min(gain - 1, Math.max(1, Math.round(gain * (0.4 + random() * 0.5)))) };
}

function harmfulGate(random: Random, soldiers: number, taken: readonly Gate[]): Gate {
  const labels = taken.map(gateLabel);
  for (;;) {
    const gate: Gate =
      random() < 0.4
        ? { op: 'divide', value: randomInt(random, 2, 4) }
        : { op: 'subtract', value: Math.max(1, Math.round(soldiers * (0.2 + random() * 0.5))) };
    if (!labels.includes(gateLabel(gate))) return gate;
  }
}

/** The gate an army meets in its own lane; the second army sees the course mirrored. */
export function gateAt(course: Course, seat: Seat, row: number, lane: Lane): Gate {
  return course[row]![seat === 0 ? lane : ((2 - lane) as Lane)];
}
