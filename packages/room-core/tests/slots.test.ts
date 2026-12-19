import { describe, expect, it } from 'vitest';
import { HOST, T0, closes, command, game, join, newRoom, sentTo } from './helpers';

// Ported from server/internal/session/session_test.go (slot and token cases).
// TestHelloRejectsInvalidToken: token format is checked by @pd/protocol
// (auth_failed); the room only rejects an empty token hash.

describe('join (TestHelloAssignsSlotsInOrder)', () => {
  it('assigns slots in order with labels and colors, then reports room_full', () => {
    const room = newRoom();
    const expected = [
      [1, 'P1', 'red'],
      [2, 'P2', 'blue'],
      [3, 'P3', 'green'],
      [4, 'P4', 'yellow'],
    ] as const;
    expected.forEach(([slot, label, color], i) => {
      const effects = join(room, `c${i}`, `token-${i}`);
      expect(sentTo(effects, `c${i}`)).toEqual([
        {
          type: 'welcome',
          slot,
          label,
          color,
          phase: 'attract',
          game: { id: game.id, version: game.version, controller: game.controller },
        },
      ]);
      expect(sentTo(effects, HOST)).toEqual([{ type: 'player_joined', slot, label, color }]);
    });

    expect(closes(join(room, 'c5', 'token-extra'))).toEqual([{ conn: 'c5', code: 'room_full' }]);
  });

  it('takes the slot count from the manifest', () => {
    const room = newRoom({}, { ...game, maxPlayers: 2 });
    join(room, 'a', 'token-a');
    join(room, 'b', 'token-b');
    expect(closes(join(room, 'c', 'token-c'))).toEqual([{ conn: 'c', code: 'room_full' }]);
    expect(room.slots()).toHaveLength(2);
  });

  it('rejects an empty token hash', () => {
    expect(closes(join(newRoom(), 'a', ''))).toEqual([{ conn: 'a', code: 'auth_failed' }]);
  });

  it('rejects messages before join and a second join', () => {
    const room = newRoom();
    room.controllerConnected('a', T0);
    const early = room.controllerMessage('a', { type: 'leave' }, T0);
    expect(sentTo(early, 'a')).toMatchObject([{ type: 'error', code: 'invalid_input' }]);
    join(room, 'a', 'token-a');
    const again = room.controllerMessage('a', { type: 'join', playerToken: 'token-b', appVersion: '1' }, T0);
    expect(sentTo(again, 'a')).toMatchObject([{ type: 'error', code: 'invalid_input' }]);
  });
});

describe('duplicate and reconnect', () => {
  it('rejects a token that is already connected (TestHelloRejectsDuplicateActiveToken)', () => {
    const room = newRoom();
    join(room, 'a', 'token-dup');
    expect(closes(join(room, 'b', 'token-dup'))).toEqual([{ conn: 'b', code: 'token_in_use' }]);
    expect(room.slots()[0]).toMatchObject({ slot: 1, connected: true });
  });

  it('reclaims the slot after a disconnect (TestReconnectReclaimsSlot)', () => {
    const room = newRoom();
    join(room, 'old', 'token-reconnect');

    expect(sentTo(room.disconnected('stranger', T0), HOST)).toEqual([]);
    expect(sentTo(room.disconnected('old', T0), HOST)).toEqual([
      { type: 'player_left', slot: 1, reason: 'disconnected' },
    ]);

    const effects = join(room, 'new', 'token-reconnect');
    expect(sentTo(effects, 'new')).toMatchObject([{ type: 'welcome', slot: 1 }]);
    expect(room.slots()[0]).toMatchObject({ connected: true });

    expect(room.disconnected('old', T0)).toEqual([]);
    expect(room.slots()[0]).toMatchObject({ connected: true });
    expect(sentTo(room.disconnected('new', T0), HOST)).toHaveLength(1);
  });

  it('gives an unknown token the next free slot (TestUnknownTokenClaimsFreeSlot)', () => {
    const room = newRoom();
    join(room, 'a', 'token-first');
    expect(sentTo(join(room, 'b', 'token-second'), 'b')).toMatchObject([{ type: 'welcome', slot: 2 }]);
  });

  it('keeps the slot reserved after leave (TestLeaveKeepsSlotReserved)', () => {
    const room = newRoom();
    join(room, 'a', 'token-leave');
    const effects = room.controllerMessage('a', { type: 'leave' }, T0);
    expect(sentTo(effects, HOST)).toEqual([{ type: 'player_left', slot: 1, reason: 'left' }]);
    expect(room.slots()[0]).toMatchObject({ assigned: true, connected: false });
    expect(sentTo(join(room, 'b', 'token-leave'), 'b')).toMatchObject([{ type: 'welcome', slot: 1 }]);
  });
});

describe('kick', () => {
  it('clears the slot and blocks the token (TestKickClearsSlot)', () => {
    const room = newRoom();
    join(room, 'a', 'token-kick');
    join(room, 'b', 'token-other');

    const effects = room.hostMessage(HOST, { type: 'host_command', command: 'kick', slot: 2 }, T0);
    expect(closes(effects)).toEqual([{ conn: 'b', code: 'kicked' }]);
    expect(sentTo(effects, HOST)).toEqual([
      { type: 'player_left', slot: 2, reason: 'kicked' },
      { type: 'host_command', command: 'kick', slot: 2 },
    ]);
    expect(room.slots()[1]).toMatchObject({ assigned: false, connected: false });

    expect(room.disconnected('b', T0)).toEqual([]);
    expect(closes(join(room, 'b2', 'token-other'))).toEqual([{ conn: 'b2', code: 'kicked' }]);
    expect(sentTo(join(room, 'c', 'token-replacement'), 'c')).toMatchObject([{ type: 'welcome', slot: 2 }]);
    expect(room.slots()[0]).toMatchObject({ connected: true });
  });

  it.each([2, 5])('denies a kick of slot %i that is not assigned (TestKickOfUnassignedSlotIsRejected)', (slot) => {
    const room = newRoom();
    const effects = room.hostMessage(HOST, { type: 'host_command', command: 'kick', slot }, T0);
    expect(sentTo(effects, HOST)).toMatchObject([
      { type: 'host_denied', command: 'kick', slot, code: 'not_authorized' },
    ]);
  });
});

describe('end (TestEndClearsSlotsAndRejectsNewHellos)', () => {
  it('tells everyone, ends the room, and rejects later messages', () => {
    const room = newRoom();
    join(room, 'a', 'token-end');
    command(room, 'start');

    const effects = command(room, 'end');
    expect(sentTo(effects, 'a')).toEqual([{ type: 'phase', phase: 'ended', roundId: 0 }]);
    expect(sentTo(effects, HOST)).toEqual([{ type: 'host_command', command: 'end' }]);
    expect(effects.at(-1)).toEqual({ kind: 'end' });
    expect(room.isEnded).toBe(true);
    expect(room.phase).toBe('ended');
    expect(room.roundId).toBe(0);
    expect(room.slots().every((slot) => !slot.assigned)).toBe(true);

    expect(closes(join(room, 'b', 'token-end'))).toEqual([{ conn: 'b', code: 'room_not_found' }]);
    expect(closes(command(room, 'start'))).toEqual([{ conn: HOST, code: 'room_not_found' }]);
  });
});
