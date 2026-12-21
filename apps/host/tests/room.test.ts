import { describe, expect, it } from 'vitest';
import { availableCommands, reduceRoom, type HostRoom } from '../src/room';

const STATE = {
  type: 'room_state',
  code: 'K7M2Q',
  gameId: 'proszkowska-drift',
  phase: 'attract',
  roundId: 0,
  slots: [
    { slot: 1, label: 'P1', color: 'red', connected: true, reserved: true },
    { slot: 2, label: 'P2', color: 'blue', connected: false, reserved: false },
    { slot: 3, label: 'P3', color: 'green', connected: false, reserved: true },
  ],
} as const;

function room(): HostRoom {
  return reduceRoom(undefined, { ...STATE, slots: [...STATE.slots] })!;
}

describe('reduceRoom', () => {
  it('takes the room state, including reserved slots of disconnected players', () => {
    expect(room()).toEqual({
      code: 'K7M2Q',
      gameId: 'proszkowska-drift',
      phase: 'attract',
      roundId: 0,
      slots: [
        { slot: 1, label: 'P1', color: 'red', connected: true, reserved: true },
        { slot: 2, label: 'P2', color: 'blue', connected: false, reserved: false },
        { slot: 3, label: 'P3', color: 'green', connected: false, reserved: true },
      ],
    });
  });

  it('takes reservations from a fresh page load without earlier events (reload)', () => {
    expect(reduceRoom(undefined, { ...STATE, slots: [...STATE.slots] })?.slots[2]).toMatchObject({
      connected: false,
      reserved: true,
    });
  });

  it('frees a slot on a kick echo', () => {
    expect(reduceRoom(room(), { type: 'host_command', command: 'kick', slot: 3 })?.slots[2]).toMatchObject({
      connected: false,
      reserved: false,
    });
  });

  it('tracks joins, leaves, and kicks', () => {
    let next = reduceRoom(room(), { type: 'player_joined', slot: 2, label: 'P2', color: 'blue' });
    expect(next?.slots[1]).toMatchObject({ connected: true, reserved: true });
    next = reduceRoom(next, { type: 'player_left', slot: 2, reason: 'disconnected' });
    expect(next?.slots[1]).toMatchObject({ connected: false, reserved: true });
    next = reduceRoom(next, { type: 'player_left', slot: 2, reason: 'kicked' });
    expect(next?.slots[1]).toMatchObject({ connected: false, reserved: false });
  });

  it('follows player names and drops them with the slot (D-65)', () => {
    const joined = { type: 'player_joined', slot: 2, label: 'P2', color: 'blue' } as const;
    const named = reduceRoom(room(), { ...joined, name: 'Ana' });
    expect(named?.slots[1]).toMatchObject({ label: 'P2', name: 'Ana' });
    expect(reduceRoom(named, { type: 'player_left', slot: 2, reason: 'disconnected' })?.slots[1]).toMatchObject({ name: 'Ana' });
    expect(reduceRoom(named, { type: 'player_left', slot: 2, reason: 'kicked' })?.slots[1]).not.toHaveProperty('name');
    expect(reduceRoom(named, { type: 'host_command', command: 'kick', slot: 2 })?.slots[1]).not.toHaveProperty('name');
    expect(reduceRoom(named, joined)?.slots[1]).not.toHaveProperty('name');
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
    expect(reduceRoom(next, { type: 'phase_reported', phase: 'paused', roundId: 0 })).toMatchObject({ phase: 'paused', roundId: 2 });
  });

  it('clears the round when the game reports ready or attract without one', () => {
    const playing = reduceRoom(room(), { type: 'phase_reported', phase: 'playing', roundId: 3 });
    expect(reduceRoom(playing, { type: 'phase_reported', phase: 'ready', roundId: 0 })).toMatchObject({ phase: 'ready', roundId: 0 });
    expect(reduceRoom(playing, { type: 'phase_reported', phase: 'attract', roundId: 0 })).toMatchObject({ phase: 'attract', roundId: 0 });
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
