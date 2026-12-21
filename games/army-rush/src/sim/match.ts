/**
 * One round of Army Rush (D-70): up to three runs, each with a countdown, the
 * gates, a battle, and its result. It advances in fixed steps, so the outcome
 * does not depend on the display's frame rate.
 */
import { fight, soldiersDuring, type BattleOutcome } from './battle';
import { createCourse, gateAt, ROWS, type Course, type Lane, type Random, type Seat } from './course';
import { CpuPlayer } from './cpu';
import { applyGate, START_SOLDIERS, type Gate } from './gates';

export const COUNTDOWN_MS = 3000;
export const BATTLE_MS = 4000;
/** The first part of the battle: the armies run to the middle, without losses. */
export const CHARGE_MS = 1000;
export const VERDICT_MS = 3000;
export const WINS_NEEDED = 2;
/** The stretch from the last row to the battle, in row distances. */
const FINISH_ROWS = 0.75;
const STEP_MS = 10;

export const SEATS = [0, 1] as const satisfies readonly Seat[];

export type Stage = 'countdown' | 'run' | 'battle' | 'verdict' | 'done';

export type MatchEvent =
  | { type: 'gate'; seat: Seat; row: number; lane: Lane; gate: Gate; before: number; after: number }
  /** The countdown of a later run; the first one begins with the match. */
  | { type: 'countdown'; run: number }
  | { type: 'run'; run: number }
  | { type: 'battle' }
  | { type: 'verdict'; winner: Seat }
  | { type: 'done'; winner: Seat };

export type Army = { lane: Lane; soldiers: number };

export type MatchSnapshot = {
  stage: Stage;
  /** Time since the stage began. */
  stageMs: number;
  /** 1 to 3. */
  run: number;
  course: Course;
  /** Time on the course; 0 during the countdown. */
  runMs: number;
  /** Time between two rows. */
  spacingMs: number;
  /** Soldiers include the losses of a running battle. */
  armies: readonly [Army, Army];
  /** Army sizes when the battle began. */
  battle: { armies: readonly [number, number]; outcome: BattleOutcome } | undefined;
  wins: readonly [number, number];
  winner: Seat | undefined;
};

export type MatchOptions = { random: Random; runMs: number; cpus: readonly Seat[] };

export class RushMatch {
  private stage: Stage = 'countdown';
  private stageMs = 0;
  private run = 1;
  private course: Course;
  private nextRow = 0;
  private armies: [Army, Army] = [newArmy(), newArmy()];
  private battle: MatchSnapshot['battle'];
  private wins: [number, number] = [0, 0];
  private winner: Seat | undefined;
  private accumulatorMs = 0;
  private readonly cpus = new Map<Seat, CpuPlayer>();

  constructor(private readonly options: MatchOptions) {
    this.course = createCourse(options.random);
    for (const seat of options.cpus) this.setCpu(seat);
  }

  /** Time between two rows. */
  get spacingMs(): number {
    return this.options.runMs / (ROWS + FINISH_ROWS);
  }

  /** When the armies pass a row, on the run's clock. */
  rowTime(row: number): number {
    return (row + 1) * this.spacingMs;
  }

  setCpu(seat: Seat): void {
    this.cpus.set(seat, new CpuPlayer(seat, this.options.random));
  }

  /** A press on a player's phone. */
  move(seat: Seat, direction: -1 | 1): void {
    if (!this.cpus.has(seat)) this.step(seat, direction);
  }

  tick(elapsedMs: number): MatchEvent[] {
    const events: MatchEvent[] = [];
    this.accumulatorMs += elapsedMs;
    while (this.accumulatorMs >= STEP_MS && this.stage !== 'done') {
      this.accumulatorMs -= STEP_MS;
      this.stageMs += STEP_MS;
      this.advance(events);
    }
    return events;
  }

  snapshot(): MatchSnapshot {
    const soldiers =
      this.stage === 'battle' && this.battle
        ? soldiersDuring(this.battle.armies, this.battle.outcome, (this.stageMs - CHARGE_MS) / (BATTLE_MS - CHARGE_MS))
        : ([this.armies[0].soldiers, this.armies[1].soldiers] as const);
    return {
      stage: this.stage,
      stageMs: this.stageMs,
      run: this.run,
      course: this.course,
      runMs: this.stage === 'countdown' ? 0 : this.stage === 'run' ? this.stageMs : this.options.runMs,
      spacingMs: this.spacingMs,
      armies: [
        { lane: this.armies[0].lane, soldiers: soldiers[0] },
        { lane: this.armies[1].lane, soldiers: soldiers[1] },
      ],
      battle: this.battle,
      wins: [...this.wins],
      winner: this.winner,
    };
  }

  private advance(events: MatchEvent[]): void {
    switch (this.stage) {
      case 'countdown':
        if (this.stageMs < COUNTDOWN_MS) return;
        this.enter('run');
        events.push({ type: 'run', run: this.run });
        return;
      case 'run':
        this.advanceRun(events);
        return;
      case 'battle': {
        if (this.stageMs < BATTLE_MS) return;
        const { winner, survivors } = this.battle!.outcome;
        this.armies[winner].soldiers = survivors;
        this.armies[winner === 0 ? 1 : 0].soldiers = 0;
        this.wins[winner] += 1;
        this.enter('verdict');
        events.push({ type: 'verdict', winner });
        return;
      }
      case 'verdict': {
        if (this.stageMs < VERDICT_MS) return;
        const { winner } = this.battle!.outcome;
        if (this.wins[winner] >= WINS_NEEDED) {
          this.winner = winner;
          this.enter('done');
          events.push({ type: 'done', winner });
          return;
        }
        this.run += 1;
        this.course = createCourse(this.options.random);
        this.nextRow = 0;
        this.armies = [newArmy(), newArmy()];
        this.battle = undefined;
        for (const seat of this.cpus.keys()) this.setCpu(seat);
        this.enter('countdown');
        events.push({ type: 'countdown', run: this.run });
        return;
      }
      case 'done':
        return;
    }
  }

  private advanceRun(events: MatchEvent[]): void {
    if (this.nextRow < ROWS) {
      for (const [seat, cpu] of this.cpus) {
        const { lane, soldiers } = this.armies[seat];
        const direction = cpu.next({
          course: this.course,
          row: this.nextRow,
          lane,
          soldiers,
          timeMs: this.stageMs,
          spacingMs: this.spacingMs,
        });
        if (direction !== 0) this.step(seat, direction);
      }
      if (this.stageMs >= this.rowTime(this.nextRow)) {
        for (const seat of SEATS) this.passRow(seat, events);
        this.nextRow += 1;
      }
    }
    if (this.stageMs < this.options.runMs) return;
    const armies = [this.armies[0].soldiers, this.armies[1].soldiers] as const;
    this.battle = { armies, outcome: fight(armies, this.options.random) };
    this.enter('battle');
    events.push({ type: 'battle' });
  }

  private passRow(seat: Seat, events: MatchEvent[]): void {
    const army = this.armies[seat];
    const gate = gateAt(this.course, seat, this.nextRow, army.lane);
    const before = army.soldiers;
    army.soldiers = applyGate(before, gate);
    events.push({ type: 'gate', seat, row: this.nextRow, lane: army.lane, gate, before, after: army.soldiers });
  }

  private step(seat: Seat, direction: -1 | 1): void {
    if (this.stage !== 'countdown' && this.stage !== 'run') return;
    const army = this.armies[seat];
    army.lane = Math.min(2, Math.max(0, army.lane + direction)) as Lane;
  }

  private enter(stage: Stage): void {
    this.stage = stage;
    this.stageMs = 0;
  }
}

function newArmy(): Army {
  return { lane: 1, soldiers: START_SOLDIERS };
}
