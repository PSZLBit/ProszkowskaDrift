/** The CPU player (D-70): picks a lane for each row, sometimes a wrong one, and walks there. */
import { gateAt, type Course, type Lane, type Random, type Seat } from './course';
import { applyGate } from './gates';

const LANES = [0, 1, 2] as const satisfies readonly Lane[];
const BEST_CHANCE = 0.75;
/** Shares of the time between two rows, so the CPU keeps up in short runs too. */
const THINK_MIN = 0.15;
const THINK_SPREAD = 0.25;
const STEP = 0.12;

export class CpuPlayer {
  private row = -1;
  private target: Lane = 1;
  private nextMoveMs = 0;

  constructor(
    private readonly seat: Seat,
    private readonly random: Random,
  ) {}

  /** The move to make now, if any. `row` is the next row and `spacingMs` the time between two rows. */
  next(state: { course: Course; row: number; lane: Lane; soldiers: number; timeMs: number; spacingMs: number }): -1 | 0 | 1 {
    const { row, lane, timeMs, spacingMs } = state;
    if (row !== this.row) {
      this.row = row;
      this.target = this.choose(state);
      this.nextMoveMs = timeMs + spacingMs * (THINK_MIN + THINK_SPREAD * this.random());
    }
    if (lane === this.target || timeMs < this.nextMoveMs) return 0;
    this.nextMoveMs = timeMs + spacingMs * STEP;
    return this.target > lane ? 1 : -1;
  }

  private choose({ course, row, soldiers }: { course: Course; row: number; soldiers: number }): Lane {
    const result = (lane: Lane) => applyGate(soldiers, gateAt(course, this.seat, row, lane));
    const ranked = [...LANES].sort((a, b) => result(b) - result(a));
    if (this.random() < BEST_CHANCE) return ranked[0]!;
    return ranked[this.random() < 0.5 ? 1 : 2]!;
  }
}
