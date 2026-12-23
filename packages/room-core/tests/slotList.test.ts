import { describe, expect, it } from 'vitest';
import { Room, type Effect } from '../src/index';
import { HOST, T0, catalog, closes, command, customGame, game, join, newRoom, sentTo } from './helpers';

// Slots work like a list (D-72, issue #138).

function threePlayers(): Room {
  const room = newRoom();
  join(room, 'a', 'token-a', T0, 'Ana');
  join(room, 'b', 'token-b', T0, 'Bea');
  join(room, 'c', 'token-c', T0, 'Cyd');
  return room;
}

function selectGame(room: Room, gameId: string): Effect[] {
  return room.hostMessage(HOST, { type: 'select_game', gameId }, T0);
}

function kick(room: Room, slot: number): Effect[] {
  return room.hostMessage(HOST, { type: 'host_command', command: 'kick', slot }, T0);
}

/** The players by slot: the connection, `away` for a reserved slot, or `-` for a free one. */
function seats(room: Room): string[] {
  return room.snapshot().slots.map((slot) => slot.connId ?? (slot.tokenHash === undefined ? '-' : 'away'));
}

describe('changing to a smaller game', () => {
  it('moves P2 and P3 to slots 1 and 2 when P1 has left (issue #138)', () => {
    const room = threePlayers();
    room.disconnected('a', T0);

    const effects = selectGame(room, 'custom-game');
    const newGame = { id: customGame.id, version: customGame.version, controller: customGame.controller };
    expect(sentTo(effects, 'b')).toEqual([
      { type: 'welcome', slot: 1, label: 'P1', color: 'red', name: 'Bea', phase: 'attract', game: newGame },
    ]);
    expect(sentTo(effects, 'c')).toEqual([
      { type: 'welcome', slot: 2, label: 'P2', color: 'blue', name: 'Cyd', phase: 'attract', game: newGame },
    ]);
    expect(sentTo(effects, HOST)).toEqual([
      {
        type: 'room_state',
        code: 'K7M2Q',
        gameId: 'custom-game',
        phase: 'attract',
        roundId: 0,
        slots: [
          { slot: 1, label: 'P1', color: 'red', name: 'Bea', connected: true, reserved: true },
          { slot: 2, label: 'P2', color: 'blue', name: 'Cyd', connected: true, reserved: true },
        ],
      },
    ]);
  });

  it('routes input and feedback of a moved player by the new slot', () => {
    const room = threePlayers();
    command(room, 'start');
    room.controllerMessage('c', { type: 'input', seq: 7, axes: { steer: 0 }, buttons: { gas: true } }, T0);
    command(room, 'reset');
    room.disconnected('a', T0);
    selectGame(room, 'custom-game');
    command(room, 'start');

    const input = (seq: number) => room.controllerMessage('c', { type: 'input', seq, axes: { x: 1 }, buttons: {} }, T0);
    // The phone goes on with its sequence, and the room still knows the last one.
    expect(sentTo(input(7), 'c')).toMatchObject([{ type: 'error', code: 'invalid_input' }]);
    expect(sentTo(input(8), HOST)).toMatchObject([{ type: 'input', slot: 2, seq: 8 }]);
    const feedback = room.hostMessage(HOST, { type: 'to_player', slot: 2, payload: { task: 1 } }, T0);
    expect(sentTo(feedback, 'c')).toHaveLength(1);
    expect(sentTo(room.disconnected('c', T0), HOST)).toEqual([{ type: 'player_left', slot: 2, reason: 'disconnected' }]);
  });

  it('lets a player who lost the place join again when a slot is free', () => {
    const room = threePlayers();
    room.disconnected('a', T0);
    selectGame(room, 'custom-game');
    expect(JSON.stringify(room.snapshot())).not.toContain('Ana');
    expect(closes(join(room, 'a2', 'token-a'))).toEqual([{ conn: 'a2', code: 'room_full' }]);
    selectGame(room, 'test-game');
    expect(sentTo(join(room, 'a3', 'token-a'), 'a3')).toMatchObject([{ type: 'welcome', slot: 3 }]);
  });

  it('keeps the place of an away player while the new game has room for it', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    join(room, 'b', 'token-b');
    room.disconnected('a', T0);
    const effects = selectGame(room, 'custom-game');
    expect(seats(room)).toEqual(['away', 'b']);
    expect(sentTo(effects, 'b')).toMatchObject([{ type: 'game_changed' }]);
    expect(sentTo(join(room, 'a2', 'token-a'), 'a2')).toMatchObject([{ type: 'welcome', slot: 1 }]);
  });

  it('gives up only as many away places as needed, the last ones first', () => {
    const room = threePlayers();
    join(room, 'd', 'token-d');
    for (const conn of ['a', 'b', 'd']) {
      room.disconnected(conn, T0);
    }
    selectGame(room, 'custom-game');
    expect(seats(room)).toEqual(['away', 'c']);
    expect(sentTo(join(room, 'a2', 'token-a'), 'a2')).toMatchObject([{ type: 'welcome', slot: 1, name: 'Ana' }]);
  });

  it('keeps moved players across a restore from the snapshot', () => {
    const room = threePlayers();
    room.disconnected('a', T0);
    selectGame(room, 'custom-game');
    const restored = Room.restore(room.snapshot(), { options: { resolveGame: (id) => catalog.get(id) } });
    command(restored, 'start');
    const input = restored.controllerMessage('b', { type: 'input', seq: 1, axes: { x: 1 }, buttons: {} }, T0);
    expect(sentTo(input, HOST)).toMatchObject([{ type: 'input', slot: 1 }]);
  });
});

describe('closing the gap of a kicked player', () => {
  it('moves the players behind it up at once between rounds', () => {
    const room = threePlayers();
    const effects = kick(room, 1);
    expect(seats(room)).toEqual(['b', 'c', '-', '-']);
    expect(sentTo(effects, HOST)).toMatchObject([
      { type: 'player_left', slot: 1, reason: 'kicked' },
      { type: 'host_command', command: 'kick', slot: 1 },
      { type: 'room_state', slots: [{ slot: 1, name: 'Bea' }, { slot: 2, name: 'Cyd' }, { reserved: false }, { reserved: false }] },
    ]);
    expect(sentTo(effects, 'b')).toMatchObject([{ type: 'welcome', slot: 1, color: 'red', game: { id: game.id } }]);
    expect(sentTo(effects, 'c')).toMatchObject([{ type: 'welcome', slot: 2, color: 'blue' }]);
    expect(closes(join(room, 'a2', 'token-a'))).toEqual([{ conn: 'a2', code: 'kicked' }]);
    expect(sentTo(join(room, 'd', 'token-d'), 'd')).toMatchObject([{ type: 'welcome', slot: 3 }]);
  });

  it('sends nothing extra when the last player is kicked', () => {
    const room = threePlayers();
    const effects = kick(room, 3);
    expect(sentTo(effects, HOST)).toHaveLength(2);
    expect(sentTo(effects, 'a')).toEqual([]);
  });

  it('waits for the end of the round and its results', () => {
    const room = threePlayers();
    command(room, 'start');
    kick(room, 1);
    expect(seats(room)).toEqual(['-', 'b', 'c', '-']);
    room.hostMessage(HOST, { type: 'phase', phase: 'results', roundId: 1 }, T0);
    expect(seats(room)).toEqual(['-', 'b', 'c', '-']);

    const effects = command(room, 'start');
    expect(seats(room)).toEqual(['b', 'c', '-', '-']);
    // The game reads the players when the round starts, so it needs the new slots first.
    expect(sentTo(effects, HOST)).toMatchObject([{ type: 'room_state', phase: 'results' }, { type: 'host_command', command: 'start', roundId: 2 }]);
  });

  it('closes the gap after a reset and after a reported ready', () => {
    const reset = threePlayers();
    command(reset, 'start');
    kick(reset, 1);
    expect(sentTo(command(reset, 'reset'), HOST)).toMatchObject([
      { type: 'host_command', command: 'reset' },
      { type: 'room_state', phase: 'ready' },
    ]);
    expect(seats(reset)).toEqual(['b', 'c', '-', '-']);

    const reported = threePlayers();
    command(reported, 'start');
    kick(reported, 1);
    reported.hostMessage(HOST, { type: 'phase', phase: 'ready', roundId: 0 }, T0);
    expect(seats(reported)).toEqual(['b', 'c', '-', '-']);
  });

  it('does not move anyone for a player who is only away (D-24)', () => {
    const room = threePlayers();
    room.disconnected('a', T0);
    command(room, 'start');
    command(room, 'reset');
    expect(seats(room)).toEqual(['away', 'b', 'c', '-']);
  });
});
