import { describe, expect, it } from 'vitest';
import { fail } from '@pd/protocol';
import { HOST, T0, closes, join, newRoom, sentTo } from './helpers';

// Frames that fail @pd/protocol parsing (D-57): the Durable Object passes the
// failure to the room so it counts toward the abuse thresholds.

describe('rejectFrame', () => {
  it('drops unknown types silently', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    expect(room.rejectFrame('a', 'controller', 'dance', fail('unknown_type', 'unknown'), T0)).toEqual([]);
    expect(room.rejectFrame(HOST, 'host', 'dance', fail('unknown_type', 'unknown'), T0)).toEqual([]);
  });

  it('answers a controller with an error and closes after the invalid threshold', () => {
    const room = newRoom();
    join(room, 'a', 'token-a');
    const first = room.rejectFrame('a', 'controller', 'input', fail('payload_too_large', 'too big'), T0);
    expect(sentTo(first, 'a')).toEqual([{ type: 'error', code: 'payload_too_large', message: 'too big' }]);
    for (let i = 0; i < 8; i++) {
      expect(closes(room.rejectFrame('a', 'controller', 'input', fail('invalid_input', 'bad'), T0))).toEqual([]);
    }
    expect(closes(room.rejectFrame('a', 'controller', 'input', fail('invalid_input', 'bad'), T0))).toEqual([
      { conn: 'a', code: 'invalid_input' },
    ]);
  });

  it('closes on a fatal failure', () => {
    const room = newRoom();
    room.controllerConnected('a', T0);
    expect(closes(room.rejectFrame('a', 'controller', undefined, fail('protocol_mismatch', 'v1'), T0))).toEqual([
      { conn: 'a', code: 'protocol_mismatch' },
    ]);
    room.controllerConnected('b', T0);
    expect(closes(room.rejectFrame('b', 'controller', 'join', fail('auth_failed', 'bad token'), T0))).toEqual([
      { conn: 'b', code: 'auth_failed' },
    ]);
  });

  it('answers the host with host_denied for an unknown command and ignores other bad frames', () => {
    const room = newRoom();
    expect(sentTo(room.rejectFrame(HOST, 'host', 'host_command', fail('not_authorized', 'unknown command'), T0), HOST)).toEqual([
      { type: 'host_denied', command: 'host_command', code: 'not_authorized', message: 'unknown command' },
    ]);
    expect(room.rejectFrame(HOST, 'host', 'phase', fail('invalid_input', 'bad phase'), T0)).toEqual([]);
    expect(closes(room.rejectFrame(HOST, 'host', undefined, fail('protocol_mismatch', 'v1'), T0))).toEqual([
      { conn: HOST, code: 'protocol_mismatch' },
    ]);
  });
});
