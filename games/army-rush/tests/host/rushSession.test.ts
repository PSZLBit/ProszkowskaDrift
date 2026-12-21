import { describe, expect, it } from 'vitest';
import type { Phase } from '@pd/protocol';
import { RushSession, type Names, type RushView } from '../../src/host/rushSession';
import { seeded } from '../random';
import { fakeHostSdk } from './fakeHostSdk';

function setup(options: { connected?: number[]; phase?: Phase } = {}) {
  const room = fakeHostSdk({ connected: [1, 2], ...options });
  const calls: string[] = [];
  let names: Names = ['', ''];
  const view: RushView = {
    showIdle: () => void calls.push('idle'),
    beginMatch: (value) => {
      calls.push('begin');
      names = value;
    },
    draw: () => {},
    showResults: () => void calls.push('results'),
    setNames: (value) => void (names = value),
    setPaused: (paused) => void calls.push(paused ? 'paused' : 'resumed'),
  };
  const session = new RushSession({ sdk: room.sdk, view, runMs: 5000, random: seeded(1) });
  session.start();
  const command = (name: string, extra: { slot?: number; roundId?: number } = {}) =>
    room.emit('host_command', { command: name, ...extra } as never);
  return {
    room,
    session,
    calls,
    command,
    names: () => names,
    lane: (seat: 0 | 1) => session.snapshot()!.armies[seat].lane,
    until(stage: string) {
      for (let i = 0; session.snapshot()?.stage !== stage; i += 1) {
        if (i > 10_000) throw new Error(`never reached ${stage}`);
        session.tick(20);
      }
    },
  };
}

describe('RushSession', () => {
  it('starts a round and reports playing', () => {
    const { room, command, calls, names } = setup();
    room.slots[0]!.name = 'Ana';
    command('start', { roundId: 3 });
    expect(room.phases).toEqual([{ phase: 'playing', roundId: 3 }]);
    expect(calls).toEqual(['idle', 'begin']);
    expect(names()).toEqual(['Ana', 'P2']);
    expect(room.lastStatus(1)).toBe('Run 1: get ready');
  });

  it('moves one lane per press, however long it is held', () => {
    const { room, command, lane } = setup();
    command('start', { roundId: 1 });
    room.input(1, 'right');
    room.input(1, 'right');
    expect([lane(0), lane(1)]).toEqual([2, 1]);
    room.input(1);
    room.input(1, 'left');
    room.input(2, 'left');
    expect([lane(0), lane(1)]).toEqual([1, 0]);
  });

  it('shows the soldiers on the phone and buzzes after a gate', () => {
    const { room, session, command, until } = setup();
    command('start', { roundId: 1 });
    until('battle');
    const buzzes = room.toPlayer.filter(({ slot, payload }) => slot === 1 && 'vibrate' in payload);
    expect(buzzes).toHaveLength(8);
    const { soldiers } = session.snapshot()!.armies[0];
    expect(buzzes.at(-1)!.payload['status']).toBe(`${soldiers} ${soldiers === 1 ? 'soldier' : 'soldiers'}`);
  });

  it('plays to the results with one winner and one loser', () => {
    const { room, command, calls, until } = setup();
    command('start', { roundId: 2 });
    until('done');
    expect(room.phases.at(-1)).toEqual({ phase: 'results', roundId: 2 });
    expect(calls.at(-1)).toBe('results');
    const texts = [room.lastStatus(1), room.lastStatus(2)].map(String).sort();
    expect(texts[0]).toMatch(/^You lose [01]–2$/);
    expect(texts[1]).toMatch(/^You win! 2–[01]$/);
    // Every message counts against the room's budget.
    expect(room.toPlayer.length).toBeLessThan(80);
  });

  it('announces the next run on the phones during its countdown', () => {
    const { room, session, command, until } = setup();
    command('start', { roundId: 1 });
    until('verdict');
    expect(room.lastStatus(1)).toMatch(/^You (win|lose) run 1$/);
    until('countdown');
    expect(session.snapshot()!.run).toBe(2);
    expect([room.lastStatus(1), room.lastStatus(2)]).toEqual(['Run 2: get ready', 'Run 2: get ready']);
  });

  it('stands still while paused', () => {
    const { room, session, command, calls, lane } = setup();
    command('start', { roundId: 1 });
    command('pause');
    session.tick(100);
    room.input(1, 'left');
    expect(session.snapshot()!.stageMs).toBe(0);
    expect(lane(0)).toBe(1);
    expect(room.phases.at(-1)!.phase).toBe('paused');
    command('resume');
    session.tick(100);
    expect(session.snapshot()!.stageMs).toBe(100);
    expect(room.phases.at(-1)!.phase).toBe('playing');
    expect(calls.slice(-2)).toEqual(['paused', 'resumed']);
  });

  it('goes back to ready on reset', () => {
    const { room, session, command, calls } = setup();
    command('start', { roundId: 1 });
    command('pause');
    command('reset');
    expect(session.snapshot()).toBeUndefined();
    expect(room.phases.at(-1)).toEqual({ phase: 'ready', roundId: 0 });
    expect(room.lastStatus(1)).toBe('');
    expect(calls.at(-1)).toBe('idle');
  });

  it('lets the CPU play for a single player and for a removed one', () => {
    const solo = setup({ connected: [1] });
    solo.command('start', { roundId: 1 });
    expect(solo.names()).toEqual(['P1', 'CPU']);

    const { room, command, names, lane } = setup();
    command('start', { roundId: 1 });
    command('kick', { slot: 2 });
    expect(names()).toEqual(['P1', 'CPU']);
    room.input(2, 'left');
    expect(lane(1)).toBe(1);
  });

  it('keeps the army of a player who drops out and comes back', () => {
    const { room, command, lane } = setup();
    command('start', { roundId: 1 });
    room.input(1, 'left');
    room.leave(1);
    expect(lane(0)).toBe(0);
    room.join(1);
    expect(room.lastStatus(1)).toBe('Run 1: get ready');
    room.input(1, 'right');
    expect(lane(0)).toBe(1);
  });

  it('asks a player who joins during a round to wait', () => {
    const { room, command, lane } = setup({ connected: [1] });
    command('start', { roundId: 1 });
    room.join(2);
    expect(room.lastStatus(2)).toBe('You play in the next round');
    room.input(2, 'left');
    expect(lane(1)).toBe(1);
  });

  it('puts the room back to ready after a host reload', () => {
    const { room } = setup({ phase: 'playing' });
    expect(room.phases).toEqual([{ phase: 'ready', roundId: 0 }]);
  });

  it('follows the room after a reconnect', () => {
    const { room, command, calls, until } = setup();
    command('start', { roundId: 4 });
    room.emit('room_state', { phase: 'paused', roundId: 4, slots: room.slots } as never);
    expect(calls.at(-1)).toBe('paused');
    command('resume');
    until('done');
    const reported = room.phases.length;
    room.emit('room_state', { phase: 'playing', roundId: 4, slots: room.slots } as never);
    expect(room.phases.slice(reported)).toEqual([{ phase: 'results', roundId: 4 }]);
  });

  it('stops the match when the room was reset while the host was away', () => {
    const { room, session, command, calls } = setup();
    command('start', { roundId: 1 });
    room.emit('room_state', { phase: 'ready', roundId: 0, slots: room.slots } as never);
    expect(session.snapshot()).toBeUndefined();
    expect(calls.at(-1)).toBe('idle');
    expect(room.phases.at(-1)).toEqual({ phase: 'ready', roundId: 0 });
    expect(room.lastStatus(1)).toBe('');
  });

  it('lets go of the room when it is disposed', () => {
    const { room, session } = setup();
    session.dispose();
    expect(room.listenerCount()).toBe(0);
  });
});
