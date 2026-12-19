import { describe, expect, it } from 'vitest';
import { availableCommands, reduceRoom, type HostRoom } from '../src/room';

const STATE = {
  type: 'room_state',
  code: 'K7M2Q',
  gameId: 'proszkowska-drift',
  phase: 'attract',
  roundId: 0,
  slots: [
    { slot: 1, label: 'P1', color: 'red', connected: true },
    { slot: 2, label: 'P2', color: 'blue', connected: false },
  ],
} as const;

function room(): HostRoom {
  return reduceRoom(undefined, { ...STATE, slots: [...STATE.slots] })!;
}

describe('reduceRoom', () => {
  it('takes the room state and marks connected slots as assigned', () => {
    expect(room()).toEqual({
      code: 'K7M2Q',
      gameId: 'proszkowska-drift',
      phase: 'attract',
      roundId: 0,
      slots: [
        { slot: 1, label: 'P1', color: 'red', connected: true, assigned: true },
        { slot: 2, label: 'P2', color: 'blue', connected: false, assigned: false },
      ],
    });
  });

  it('keeps known assignments when a new room state arrives', () => {
    let next = reduceRoom(room(), { type: 'player_left', slot: 1, reason: 'disconnected' });
    next = reduceRoom(next, { ...STATE, slots: STATE.slots.map((slot) => ({ ...slot, connected: false })) });
    expect(next?.slots[0]).toMatchObject({ connected: false, assigned: true });
  });

  it('tracks joins, leaves, and kicks', () => {
    let next = reduceRoom(room(), { type: 'player_joined', slot: 2, label: 'P2', color: 'blue' });
    expect(next?.slots[1]).toMatchObject({ connected: true, assigned: true });
    next = reduceRoom(next, { type: 'player_left', slot: 2, reason: 'disconnected' });
    expect(next?.slots[1]).toMatchObject({ connected: false, assigned: true });
    next = reduceRoom(next, { type: 'player_left', slot: 2, reason: 'kicked' });
    expect(next?.slots[1]).toMatchObject({ connected: false, assigned: false });
  });

  it.each([
    ['start', 'attract', 'playing', 3],
    ['pause', 'playing', 'paused', 0],
    ['resume', 'paused', 'playing', 0],
    ['reset', 'paused', 'ready', 0],
    ['end', 'playing', 'ended', 0],
  ] as const)('follows the accepted %s echo', (command, from, phase, roundId) => {
    const before = { ...room(), phase: from };
    const next = reduceRoom(before, { type: 'host_command', command, ...(command === 'start' ? { roundId: 3 } : {}) });
    expect(next).toMatchObject({ phase, roundId });
  });

  it('takes phases the game reported', () => {
    const next = reduceRoom(room(), { type: 'phase_reported', phase: 'results', roundId: 2 });
    expect(next).toMatchObject({ phase: 'results', roundId: 2 });
    expect(reduceRoom(next, { type: 'phase_reported', phase: 'ready', roundId: 0 })).toMatchObject({ phase: 'ready', roundId: 2 });
  });

  it('ignores player events before the room state', () => {
    expect(reduceRoom(undefined, { type: 'player_joined', slot: 1, label: 'P1', color: 'red' })).toBeUndefined();
  });
});

describe('availableCommands', () => {
  it.each([
    ['attract', { start: true, pause: false, resume: false, reset: false, end: true, selectGame: true }],
    ['ready', { start: true, pause: false, resume: false, reset: false, end: true, selectGame: true }],
    ['countdown', { start: false, pause: false, resume: false, reset: true, end: true, selectGame: false }],
    ['playing', { start: false, pause: true, resume: false, reset: true, end: true, selectGame: false }],
    ['paused', { start: false, pause: false, resume: true, reset: true, end: true, selectGame: false }],
    ['results', { start: true, pause: false, resume: false, reset: true, end: true, selectGame: true }],
    ['ended', { start: false, pause: false, resume: false, reset: false, end: false, selectGame: false }],
  ] as const)('in %s', (phase, expected) => {
    expect(availableCommands(phase)).toEqual(expected);
  });
});
