import { describe, expect, it } from 'vitest';
import type { InputValues } from '@pd/protocol';
import type { Room } from '../src/index';
import { HOST, T0, closes, command, customGame, join, newRoom, sentTo } from './helpers';

function input(room: Room, conn: string, seq: number, values: Partial<InputValues> = {}, now = T0) {
  return room.controllerMessage(conn, { type: 'input', seq, axes: values.axes ?? {}, buttons: values.buttons ?? {} }, now);
}

function errorCodes(effects: ReturnType<typeof input>, conn: string): string[] {
  return sentTo(effects, conn).flatMap((m) => (m.type === 'error' ? [m.code] : []));
}

// Ported from TestValidateInput, TestRateLimitPerSlot,
// TestReconnectResetsSequenceButNotRate, TestInputRequiresAssignedConnection,
// and the gameserver abuse thresholds (10 invalid, 20 rate-limited).

describe('input (TestValidateInput)', () => {
  it('drops input outside playing without an error', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    expect(input(room, 'a', 1)).toEqual([]);
    command(room, 'start');
    command(room, 'pause');
    expect(input(room, 'a', 2)).toEqual([]);
  });

  it('forwards valid input and rejects stale sequences and undeclared keys', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    command(room, 'start');

    expect(sentTo(input(room, 'a', 10, { axes: { steer: -0.5 }, buttons: { gas: true } }), HOST)).toEqual([
      { type: 'input', slot: 1, seq: 10, axes: { steer: -0.5 }, buttons: { gas: true } },
    ]);
    expect(errorCodes(input(room, 'a', 10), 'a')).toEqual(['invalid_input']);
    expect(errorCodes(input(room, 'a', 9), 'a')).toEqual(['invalid_input']);
    expect(errorCodes(input(room, 'a', 11, { axes: { throttle: 1 } }), 'a')).toEqual(['invalid_input']);
    expect(errorCodes(input(room, 'a', 11, { buttons: { steer: true } }), 'a')).toEqual(['invalid_input']);
    expect(sentTo(input(room, 'a', 11), HOST)).toHaveLength(1);
  });

  it('rejects input from a connection that has no slot (TestInputRequiresAssignedConnection)', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    command(room, 'start');
    room.disconnected('a', T0);
    expect(errorCodes(input(room, 'a', 1), 'a')).toEqual(['invalid_input']);
  });
});

describe('rate limit', () => {
  it('limits input per slot (TestRateLimitPerSlot)', () => {
    const room = newRoom({ rateLimit: 3, rateWindowMs: 1000 });
    join(room, 'a', 'token-a');
    command(room, 'start');
    for (let seq = 1; seq <= 3; seq++) {
      expect(sentTo(input(room, 'a', seq), HOST)).toHaveLength(1);
    }
    expect(errorCodes(input(room, 'a', 4), 'a')).toEqual(['rate_limited']);
    expect(sentTo(input(room, 'a', 5, {}, T0 + 1000), HOST)).toHaveLength(1);
  });

  it('resets the sequence but not the rate on reconnect (TestReconnectResetsSequenceButNotRate)', () => {
    const room = newRoom({ rateLimit: 2, rateWindowMs: 1000 });
    join(room, 'a', 'token-reset');
    command(room, 'start');
    input(room, 'a', 100);
    input(room, 'a', 101);
    room.disconnected('a', T0);
    expect(sentTo(join(room, 'b', 'token-reset'), 'b')).toMatchObject([{ type: 'welcome', slot: 1 }]);

    expect(errorCodes(input(room, 'b', 1), 'b')).toEqual(['rate_limited']);
    expect(sentTo(input(room, 'b', 1, {}, T0 + 1000), HOST)).toHaveLength(1);
  });
});

describe('abuse thresholds', () => {
  it('closes after 10 invalid messages in a row; an accepted input resets the count', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    command(room, 'start');
    input(room, 'a', 50);
    for (let i = 0; i < 9; i++) {
      expect(closes(input(room, 'a', 1))).toEqual([]);
    }
    input(room, 'a', 51);
    for (let i = 0; i < 9; i++) {
      expect(closes(input(room, 'a', 1))).toEqual([]);
    }
    const effects = input(room, 'a', 1);
    expect(closes(effects)).toEqual([{ conn: 'a', code: 'invalid_input' }]);
    expect(sentTo(effects, HOST)).toEqual([{ type: 'player_left', slot: 1, reason: 'disconnected' }]);
    expect(room.slots()[0]).toMatchObject({ assigned: true, connected: false });
  });

  it('closes after 20 rate-limited messages', () => {
    const room = newRoom({ rateLimit: 1, rateWindowMs: 1000 });
    join(room, 'a', 'token-a');
    command(room, 'start');
    input(room, 'a', 1);
    for (let i = 0; i < 19; i++) {
      expect(closes(input(room, 'a', i + 2))).toEqual([]);
    }
    expect(closes(input(room, 'a', 99))).toEqual([{ conn: 'a', code: 'rate_limited' }]);
  });
});

describe('custom', () => {
  it('is rejected for a layout controller', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    command(room, 'start');
    const effects = room.controllerMessage('a', { type: 'custom', payload: { tap: 1 } }, T0);
    expect(errorCodes(effects, 'a')).toEqual(['invalid_input']);
  });

  it('is forwarded for a custom controller while playing', () => {
    const room = newRoom({}, customGame);
    join(room, 'a', 'token-a');
    expect(room.controllerMessage('a', { type: 'custom', payload: { tap: 1 } }, T0)).toEqual([]);
    command(room, 'start');
    expect(sentTo(room.controllerMessage('a', { type: 'custom', payload: { tap: 1 } }, T0), HOST)).toEqual([
      { type: 'custom', slot: 1, payload: { tap: 1 } },
    ]);
    expect(sentTo(input(room, 'a', 1, { axes: { x: 0.5 } }), HOST)).toHaveLength(1);
  });
});
