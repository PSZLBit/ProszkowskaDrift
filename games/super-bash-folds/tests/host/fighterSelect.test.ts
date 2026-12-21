import { describe, expect, it } from 'vitest';
import type { FighterId } from '../../src/engine/contracts';
import { FIGHTER_IDS } from '../../src/engine/roster';
import { FighterSelect, SELECT_COLUMNS, SELECT_TIME_MS } from '../../src/host/fighterSelect';

const select = (humans: Array<0 | 1>, cursors: [number, number] = [0, 1], random = () => 0) =>
  new FighterSelect({ roster: FIGHTER_IDS, humans, cursors, random });

describe('FighterSelect', () => {
  it('moves each cursor over the grid and wraps at the edges', () => {
    const picker = select([0, 1]);
    picker.move(0, -1, 0);
    expect(picker.seat(0).cursor).toBe(SELECT_COLUMNS - 1);
    picker.move(0, 0, 1);
    expect(picker.seat(0).cursor).toBe(2 * SELECT_COLUMNS - 1);
    picker.move(0, 0, 1);
    expect(picker.seat(0).cursor).toBe(SELECT_COLUMNS - 1);
    expect(picker.seat(1).cursor).toBe(1);
  });

  it('is done when both players have locked in', () => {
    const picker = select([0, 1]);
    expect(picker.confirm(0)).toBe(true);
    expect(picker.done).toBe(false);
    expect(picker.confirm(1)).toBe(true);
    expect(picker.done).toBe(true);
    expect(picker.picks()).toEqual([FIGHTER_IDS[0], FIGHTER_IDS[1]]);
  });

  it('refuses a fighter the other player has locked in', () => {
    const picker = select([0, 1], [3, 3]);
    expect(picker.confirm(0)).toBe(true);
    expect(picker.confirm(1)).toBe(false);
    expect(picker.seat(1).ready).toBe(false);
  });

  it('keeps a locked cursor still until it is unlocked', () => {
    const picker = select([0, 1]);
    picker.confirm(0);
    picker.move(0, 1, 0);
    expect(picker.seat(0).cursor).toBe(0);
    picker.cancel(0);
    picker.move(0, 1, 0);
    expect(picker.seat(0).cursor).toBe(1);
  });

  it('gives a single player a CPU opponent with a different fighter', () => {
    const picker = select([1], [0, 0]);
    picker.confirm(1);
    expect(picker.done).toBe(true);
    const picks = picker.picks();
    expect(picks[1]).toBe(FIGHTER_IDS[0]);
    expect(picks[0]).not.toBe(picks[1]);
  });

  it('locks everyone in when the time is up, without a duplicate', () => {
    const picker = select([0, 1], [2, 2]);
    picker.tick(SELECT_TIME_MS - 1);
    expect(picker.done).toBe(false);
    picker.tick(1);
    expect(picker.done).toBe(true);
    const picks: FighterId[] = picker.picks();
    expect(picks).toEqual([FIGHTER_IDS[2], FIGHTER_IDS[3]]);
  });

  it('goes on with a CPU when a player is removed', () => {
    const picker = select([0, 1]);
    picker.confirm(0);
    picker.replaceWithCpu(1);
    expect(picker.done).toBe(true);
    expect(picker.seat(1).cpu).toBe(true);
  });
});
