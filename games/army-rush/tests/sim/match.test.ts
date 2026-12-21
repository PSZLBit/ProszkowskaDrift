import { describe, expect, it } from 'vitest';
import { gateAt, ROWS, type Seat } from '../../src/sim/course';
import { applyGate, START_SOLDIERS } from '../../src/sim/gates';
import { BATTLE_MS, COUNTDOWN_MS, RushMatch, VERDICT_MS, type MatchEvent } from '../../src/sim/match';
import { seeded } from '../random';

const RUN_MS = 22_000;

function newMatch(seed = 1, cpus: Seat[] = []) {
  return new RushMatch({ random: seeded(seed), runMs: RUN_MS, cpus });
}

/** Ticks until the match reaches `stage` and returns all events on the way. */
function until(match: RushMatch, stage: string, stepMs = 20): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (let i = 0; match.snapshot().stage !== stage; i += 1) {
    if (i > 100_000) throw new Error(`never reached ${stage}`);
    events.push(...match.tick(stepMs));
  }
  return events;
}

describe('RushMatch', () => {
  it('starts both armies in the middle lane with ten soldiers', () => {
    const { stage, run, armies, wins } = newMatch().snapshot();
    expect(stage).toBe('countdown');
    expect(run).toBe(1);
    expect(armies.map(({ lane, soldiers }) => [lane, soldiers])).toEqual([[1, START_SOLDIERS], [1, START_SOLDIERS]]);
    expect(wins).toEqual([0, 0]);
  });

  it('moves one army by one lane and stops at the edge', () => {
    const match = newMatch();
    match.move(0, -1);
    expect(match.snapshot().armies.map(({ lane }) => lane)).toEqual([0, 1]);
    match.move(0, -1);
    expect(match.snapshot().armies[0].lane).toBe(0);
    match.move(1, 1);
    match.move(1, 1);
    expect(match.snapshot().armies[1].lane).toBe(2);
  });

  it('applies the gate of the lane the army is in when it passes the row', () => {
    const match = newMatch();
    until(match, 'run');
    const spacing = match.rowTime(1) - match.rowTime(0);
    match.move(0, -1);
    match.tick(match.rowTime(0) - 100);
    match.move(0, 1);
    const { course } = match.snapshot();
    expect(match.snapshot().armies[0].soldiers).toBe(START_SOLDIERS);
    const events = match.tick(200);
    const gates = events.filter((event) => event.type === 'gate');
    expect(gates).toHaveLength(2);
    expect(match.snapshot().armies[0].soldiers).toBe(applyGate(START_SOLDIERS, gateAt(course, 0, 0, 1)));
    // Moving after the row changes nothing.
    match.move(0, 1);
    match.tick(100);
    expect(match.snapshot().armies[0].soldiers).toBe(applyGate(START_SOLDIERS, gateAt(course, 0, 0, 1)));
    expect(spacing).toBeGreaterThan(2000);
  });

  it('gives mirrored choices the same army', () => {
    const match = newMatch(4);
    match.move(0, -1);
    match.move(1, 1);
    until(match, 'battle');
    const { armies } = match.snapshot();
    expect(armies[0].soldiers).toBe(armies[1].soldiers);
  });

  it('passes every row once and ignores moves after the run', () => {
    const match = newMatch(2);
    const events = until(match, 'battle');
    expect(events.filter((event) => event.type === 'gate')).toHaveLength(ROWS * 2);
    const lane = match.snapshot().armies[0].lane;
    match.move(0, lane === 0 ? 1 : -1);
    expect(match.snapshot().armies[0].lane).toBe(lane);
  });

  it('ends with two wins after two or three runs', () => {
    const scores = new Set<string>();
    for (let seed = 0; seed < 40; seed += 1) {
      const match = newMatch(seed);
      const events = until(match, 'done', 50);
      const { wins, run, winner } = match.snapshot();
      expect(wins[winner!]).toBe(2);
      expect(run).toBe(wins[0] + wins[1]);
      expect(events.filter((event) => event.type === 'verdict')).toHaveLength(run);
      scores.add([...wins].sort().join('-'));
    }
    expect([...scores].sort()).toEqual(['0-2', '1-2']);
  });

  it('draws a new course for each run', () => {
    const match = newMatch(5);
    const first = match.snapshot().course;
    until(match, 'verdict');
    until(match, 'countdown');
    expect(match.snapshot().course).not.toEqual(first);
    expect(match.snapshot().armies[0].soldiers).toBe(START_SOLDIERS);
  });

  it('does not depend on the frame length', () => {
    const play = (stepMs: number) => {
      const match = newMatch(9, [0, 1]);
      const events = until(match, 'done', stepMs);
      return { events, wins: match.snapshot().wins };
    };
    expect(play(7)).toEqual(play(250));
  });

  it('takes the planned time for one run', () => {
    const match = newMatch();
    let elapsed = 0;
    while (match.snapshot().run === 1 && match.snapshot().stage !== 'done') {
      match.tick(10);
      elapsed += 10;
    }
    expect(Math.abs(elapsed - (COUNTDOWN_MS + RUN_MS + BATTLE_MS + VERDICT_MS))).toBeLessThan(100);
  });
});

describe('the CPU', () => {
  it('takes the best gate in about three rows out of four', () => {
    let best = 0;
    let rows = 0;
    for (let seed = 0; seed < 150; seed += 1) {
      const match = newMatch(seed, [1]);
      const { course } = match.snapshot();
      for (const event of until(match, 'battle')) {
        if (event.type !== 'gate' || event.seat !== 1) continue;
        const options = ([0, 1, 2] as const).map((lane) => applyGate(event.before, gateAt(course, 1, event.row, lane)));
        rows += 1;
        if (event.after === Math.max(...options)) best += 1;
      }
    }
    expect(best / rows).toBeGreaterThan(0.68);
    expect(best / rows).toBeLessThan(0.85);
  });

  it('still reaches every lane in the shortest run', () => {
    const match = new RushMatch({ random: seeded(3), runMs: 5000, cpus: [0, 1] });
    const lanes = new Set(until(match, 'battle').flatMap((event) => (event.type === 'gate' ? [event.lane] : [])));
    expect(lanes.size).toBe(3);
  });

  it('takes over an army during a run and ignores its phone', () => {
    const match = newMatch(6);
    until(match, 'run');
    match.setCpu(0);
    const { lane } = match.snapshot().armies[0];
    match.move(0, lane === 2 ? -1 : 1);
    expect(match.snapshot().armies[0].lane).toBe(lane);
    const lanes = new Set(until(match, 'battle').flatMap((event) => (event.type === 'gate' && event.seat === 0 ? [event.lane] : [])));
    expect(lanes.size).toBeGreaterThan(1);
  });
});
