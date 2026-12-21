import type { FighterId, PlayerSlot } from '../engine/contracts';

export const SELECT_COLUMNS = 7;
/** After this time everyone plays the fighter under their cursor. */
export const SELECT_TIME_MS = 30_000;

export type SelectSeat = { cursor: number; ready: boolean; cpu: boolean };

export type FighterSelectOptions = {
  roster: readonly FighterId[];
  /** Seats with a phone; the others are played by the CPU. */
  humans: readonly PlayerSlot[];
  cursors: readonly [number, number];
  /** 0 (inclusive) to 1 (exclusive), for the CPU's fighter. */
  random: () => number;
};

/**
 * The fighter select that opens every round (D-68). The two fighters are always
 * different, because each has a single look.
 */
export class FighterSelect {
  readonly roster: readonly FighterId[];
  remainingMs = SELECT_TIME_MS;
  private readonly seats: [SelectSeat, SelectSeat];
  private readonly random: () => number;

  constructor({ roster, humans, cursors, random }: FighterSelectOptions) {
    this.roster = roster;
    this.random = random;
    const seat = (slot: PlayerSlot): SelectSeat => ({ cursor: cursors[slot], ready: false, cpu: !humans.includes(slot) });
    this.seats = [seat(0), seat(1)];
  }

  seat(slot: PlayerSlot): Readonly<SelectSeat> {
    return this.seats[slot];
  }

  get done(): boolean {
    return this.seats.every((seat) => seat.cpu || seat.ready);
  }

  move(slot: PlayerSlot, dx: number, dy: number): void {
    const seat = this.seats[slot];
    if (seat.cpu || seat.ready) return;
    const rows = Math.ceil(this.roster.length / SELECT_COLUMNS);
    const column = ((seat.cursor % SELECT_COLUMNS) + dx + SELECT_COLUMNS) % SELECT_COLUMNS;
    const row = (Math.floor(seat.cursor / SELECT_COLUMNS) + dy + rows) % rows;
    const target = column + row * SELECT_COLUMNS;
    seat.cursor = Math.min(target, this.roster.length - 1);
  }

  /** Locks the fighter in; false when the other player already has it. */
  confirm(slot: PlayerSlot): boolean {
    const seat = this.seats[slot];
    if (seat.cpu || seat.ready || this.takenBy(slot) === seat.cursor) return false;
    seat.ready = true;
    return true;
  }

  cancel(slot: PlayerSlot): void {
    this.seats[slot].ready = false;
  }

  replaceWithCpu(slot: PlayerSlot): void {
    this.seats[slot].cpu = true;
    this.seats[slot].ready = false;
  }

  tick(elapsedMs: number): void {
    this.remainingMs = Math.max(0, this.remainingMs - elapsedMs);
    if (this.remainingMs > 0) return;
    for (const slot of [0, 1] as const) {
      const seat = this.seats[slot];
      if (seat.cpu || seat.ready) continue;
      if (this.takenBy(slot) === seat.cursor) seat.cursor = (seat.cursor + 1) % this.roster.length;
      seat.ready = true;
    }
  }

  /** The fighters for the match, once `done`. */
  picks(): [FighterId, FighterId] {
    for (const slot of [0, 1] as const) {
      const seat = this.seats[slot];
      if (!seat.cpu) continue;
      const free = this.roster.map((_, index) => index).filter((index) => index !== this.seats[slot === 0 ? 1 : 0].cursor);
      seat.cursor = free[Math.floor(this.random() * free.length)]!;
    }
    return [this.roster[this.seats[0].cursor]!, this.roster[this.seats[1].cursor]!];
  }

  private takenBy(slot: PlayerSlot): number | undefined {
    const other = this.seats[slot === 0 ? 1 : 0];
    return !other.cpu && other.ready ? other.cursor : undefined;
  }
}
