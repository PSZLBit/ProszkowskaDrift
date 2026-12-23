import { describe, expect, it } from 'vitest';
import { Room } from '../src/index';
import { HOST, HOST_HASH, T0, catalog, closes, command, customGame, game, join, newRoom, sentTo } from './helpers';

describe('host connection', () => {
  it('sends room_state after a valid resume', () => {
    const room = Room.create({ code: 'K7M2Q', game, hostTokenHash: HOST_HASH, now: T0 });
    room.hostConnected('h', T0);
    const effects = room.hostMessage('h', { type: 'resume', hostToken: HOST_HASH }, T0);
    expect(sentTo(effects, 'h')).toEqual([
      {
        type: 'room_state',
        code: 'K7M2Q',
        gameId: 'test-game',
        phase: 'attract',
        roundId: 0,
        slots: [1, 2, 3, 4].map((slot) => ({
          slot,
          label: `P${slot}`,
          color: ['red', 'blue', 'green', 'yellow'][slot - 1],
          connected: false,
          reserved: false,
        })),
      },
    ]);
  });

  it('closes a host with a wrong token or a message before resume', () => {
    const room = Room.create({ code: 'K7M2Q', game, hostTokenHash: HOST_HASH, now: T0 });
    room.hostConnected('h1', T0);
    expect(closes(room.hostMessage('h1', { type: 'resume', hostToken: 'wrong' }, T0))).toEqual([
      { conn: 'h1', code: 'auth_failed' },
    ]);
    room.hostConnected('h2', T0);
    expect(closes(room.hostMessage('h2', { type: 'host_command', command: 'start' }, T0))).toEqual([
      { conn: 'h2', code: 'auth_failed' },
    ]);
  });

  it('rejects a second host socket while the first is connected, and accepts it after a disconnect', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    room.hostConnected('h2', T0);
    expect(closes(room.hostMessage('h2', { type: 'resume', hostToken: HOST_HASH }, T0))).toEqual([
      { conn: 'h2', code: 'token_in_use' },
    ]);

    room.disconnected(HOST, T0);
    room.hostConnected('h3', T0);
    const effects = room.hostMessage('h3', { type: 'resume', hostToken: HOST_HASH }, T0);
    expect(sentTo(effects, 'h3')).toMatchObject([
      { type: 'room_state', slots: [{ slot: 1, connected: true, reserved: true }, {}, {}, {}] },
    ]);
  });

  it('reports a disconnected slot that keeps its token as reserved, and a kicked one as free', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    join(room, 'b', 'token-b');
    room.disconnected('a', T0);
    room.disconnected(HOST, T0);
    room.hostConnected('h2', T0);
    expect(sentTo(room.hostMessage('h2', { type: 'resume', hostToken: HOST_HASH }, T0), 'h2')).toMatchObject([
      {
        type: 'room_state',
        slots: [
          { slot: 1, connected: false, reserved: true },
          { slot: 2, connected: true, reserved: true },
          { slot: 3, connected: false, reserved: false },
          { slot: 4, connected: false, reserved: false },
        ],
      },
    ]);

    room.hostMessage('h2', { type: 'host_command', command: 'kick', slot: 1 }, T0);
    room.disconnected('h2', T0);
    room.hostConnected('h3', T0);
    expect(sentTo(room.hostMessage('h3', { type: 'resume', hostToken: HOST_HASH }, T0), 'h3')).toMatchObject([
      { type: 'room_state', slots: [{ slot: 1, connected: true, reserved: true }, { slot: 2, connected: false, reserved: false }, {}, {}] },
    ]);
  });
});

// Ported from TestHostCommandTransitions.
describe('host commands (TestHostCommandTransitions)', () => {
  type Case = {
    name: string;
    connect: boolean;
    setup: Array<'start' | 'pause' | 'resume' | 'reset' | 'end'>;
    run: 'start' | 'pause' | 'resume' | 'reset' | 'end';
    phase: string;
    roundId: number;
    denied?: string;
  };
  const cases: Case[] = [
    { name: 'start with no controllers is rejected', connect: false, setup: [], run: 'start', phase: 'attract', roundId: 0, denied: 'no_players' },
    { name: 'start from attract', connect: true, setup: [], run: 'start', phase: 'playing', roundId: 1 },
    { name: 'start twice is rejected', connect: true, setup: ['start'], run: 'start', phase: 'playing', roundId: 1, denied: 'invalid_phase' },
    { name: 'pause from playing', connect: true, setup: ['start'], run: 'pause', phase: 'paused', roundId: 1 },
    { name: 'pause from attract is rejected', connect: true, setup: [], run: 'pause', phase: 'attract', roundId: 0, denied: 'invalid_phase' },
    { name: 'resume from paused', connect: true, setup: ['start', 'pause'], run: 'resume', phase: 'playing', roundId: 1 },
    { name: 'resume from playing is rejected', connect: true, setup: ['start'], run: 'resume', phase: 'playing', roundId: 1, denied: 'invalid_phase' },
    { name: 'reset returns to ready', connect: true, setup: ['start'], run: 'reset', phase: 'ready', roundId: 0 },
    { name: 'reset from attract is rejected', connect: false, setup: [], run: 'reset', phase: 'attract', roundId: 0, denied: 'invalid_phase' },
    { name: 'end from ready', connect: true, setup: ['start', 'reset'], run: 'end', phase: 'ended', roundId: 0 },
    { name: 'start after reset increments round', connect: true, setup: ['start', 'reset'], run: 'start', phase: 'playing', roundId: 1 },
  ];

  it.each(cases)('$name', ({ connect, setup, run, phase, roundId, denied }) => {
    const room = newRoom();
    if (connect) {
      join(room, 'a', 'token-host');
    }
    for (const step of setup) {
      expect(sentTo(command(room, step), HOST).some((m) => m.type === 'host_denied')).toBe(false);
    }
    const replies = sentTo(command(room, run), HOST);
    if (denied) {
      expect(replies).toMatchObject([{ type: 'host_denied', command: run, code: denied }]);
    } else {
      expect(replies).toEqual([
        run === 'start' ? { type: 'host_command', command: run, roundId } : { type: 'host_command', command: run },
      ]);
    }
    expect(room.phase).toBe(phase);
    expect(room.roundId).toBe(roundId);
  });

  it('needs minPlayers connected controllers to start', () => {
    const room = newRoom({}, { ...game, minPlayers: 2 });
    join(room, 'a', 'token-a');
    expect(sentTo(command(room, 'start'), HOST)).toMatchObject([{ type: 'host_denied', code: 'no_players' }]);
    join(room, 'b', 'token-b');
    expect(sentTo(command(room, 'start'), HOST)).toMatchObject([{ type: 'host_command', command: 'start' }]);
  });
});

describe('phase from the host (TestSetPhase)', () => {
  it('stores the phase and round and forwards it to controllers', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    const effects = room.hostMessage(HOST, { type: 'phase', phase: 'countdown', timeLeftMs: 3000, roundId: 7 }, T0);
    expect(sentTo(effects, 'a')).toEqual([{ type: 'phase', phase: 'countdown', timeLeftMs: 3000, roundId: 7 }]);
    expect(room.phase).toBe('countdown');
    expect(room.roundId).toBe(7);

    room.hostMessage(HOST, { type: 'phase', phase: 'playing', roundId: 0 }, T0);
    expect(room.roundId).toBe(7);
  });

  it('clears the round when the host reports a phase between rounds without one', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    room.hostMessage(HOST, { type: 'phase', phase: 'playing', roundId: 4 }, T0);
    const effects = room.hostMessage(HOST, { type: 'phase', phase: 'ready', roundId: 0 }, T0);
    expect(room.roundId).toBe(0);
    expect(sentTo(effects, 'a')).toEqual([{ type: 'phase', phase: 'ready', roundId: 0 }]);
  });

  it('rejects a host-reported ended phase', () => {
    const room = newRoom();
    const effects = room.hostMessage(HOST, { type: 'phase', phase: 'ended', roundId: 1 }, T0);
    expect(sentTo(effects, HOST)).toMatchObject([{ type: 'host_denied', command: 'phase', code: 'invalid_phase' }]);
    expect(room.phase).toBe('attract');
  });
});

describe('select_game', () => {
  it('switches the game between rounds', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    const effects = room.hostMessage(HOST, { type: 'select_game', gameId: 'custom-game' }, T0);
    expect(sentTo(effects, 'a')).toEqual([
      { type: 'game_changed', game: { id: customGame.id, version: customGame.version, controller: customGame.controller } },
    ]);
    expect(sentTo(effects, HOST)).toMatchObject([{ type: 'room_state', gameId: 'custom-game' }]);
    expect(room.slots()).toHaveLength(2);
    expect(catalog.size).toBe(2);
  });

  it('is denied during a round', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    command(room, 'start');
    expect(sentTo(room.hostMessage(HOST, { type: 'select_game', gameId: 'custom-game' }, T0), HOST)).toMatchObject([
      { type: 'host_denied', command: 'select_game', code: 'invalid_phase' },
    ]);
  });

  it('is denied for an unknown game', () => {
    const room = newRoom();
    expect(sentTo(room.hostMessage(HOST, { type: 'select_game', gameId: 'nope' }, T0), HOST)).toMatchObject([
      { type: 'host_denied', command: 'select_game', code: 'not_authorized' },
    ]);
  });

  it('is denied while more players are connected than the new game takes, until one is kicked', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    join(room, 'b', 'token-b');
    join(room, 'c', 'token-c');
    const before = room.snapshot();
    expect(sentTo(room.hostMessage(HOST, { type: 'select_game', gameId: 'custom-game' }, T0), HOST)).toMatchObject([
      { type: 'host_denied', command: 'select_game', code: 'invalid_phase' },
    ]);
    expect(room.snapshot()).toEqual(before);
    room.hostMessage(HOST, { type: 'host_command', command: 'kick', slot: 3 }, T0);
    expect(sentTo(room.hostMessage(HOST, { type: 'select_game', gameId: 'custom-game' }, T0), HOST)).toMatchObject([
      { type: 'room_state', gameId: 'custom-game' },
    ]);
  });
});

describe('feedback', () => {
  it('routes to_player to one slot and broadcast to every joined controller', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    join(room, 'b', 'token-b');
    room.controllerConnected('pending', T0);

    const one = room.hostMessage(HOST, { type: 'to_player', slot: 2, payload: { task: 1 } }, T0);
    expect(sentTo(one, 'b')).toEqual([{ type: 'feedback', payload: { task: 1 } }]);
    expect(sentTo(one, 'a')).toEqual([]);

    const all = room.hostMessage(HOST, { type: 'broadcast', payload: { banner: 'go' } }, T0);
    expect(sentTo(all, 'a')).toHaveLength(1);
    expect(sentTo(all, 'b')).toHaveLength(1);
    expect(sentTo(all, 'pending')).toEqual([]);

    expect(room.hostMessage(HOST, { type: 'to_player', slot: 4, payload: {} }, T0)).toEqual([]);
  });

  it('never puts a token into an outbound message', () => {
    const room = newRoom();
    const effects = [...join(room, 'a', 'secret-token'), ...command(room, 'start')];
    room.disconnected(HOST, T0);
    room.hostConnected('h2', T0);
    effects.push(...room.hostMessage('h2', { type: 'resume', hostToken: HOST_HASH }, T0));
    expect(JSON.stringify(effects)).not.toMatch(/secret-token|host-hash/);
  });
});
