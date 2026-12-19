import { describe, expect, it } from 'vitest';
import {
  MAX_CUSTOM_PAYLOAD_BYTES,
  encodeControllerInput,
  encodeMessage,
  parseControllerMessage,
  parseFrame,
  parseHostMessage,
  parseRoomToController,
  parseRoomToHost,
  type Envelope,
  type Failure,
  type JsonObject,
  type Result,
} from '../src/index';
import example from './fixtures/proszkowska-drift.manifest.json';

const TOKEN = 'abcDEF123_-abcDEF123';

function env(type: string, data: JsonObject, seq?: number): Envelope {
  return seq === undefined ? { type, data } : { type, seq, data };
}

function expectFailure(result: Result<unknown>, code: Failure['code'], pattern?: RegExp): void {
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.code).toBe(code);
    if (pattern) {
      expect(result.message).toMatch(pattern);
    }
  }
}

describe('parseHostMessage', () => {
  it.each([
    [env('resume', { hostToken: TOKEN }), { type: 'resume', hostToken: TOKEN }],
    [env('select_game', { gameId: 'proszkowska-drift' }), { type: 'select_game', gameId: 'proszkowska-drift' }],
    [env('host_command', { command: 'start' }), { type: 'host_command', command: 'start' }],
    [env('host_command', { command: 'kick', slot: 3 }), { type: 'host_command', command: 'kick', slot: 3 }],
    [
      env('phase', { phase: 'playing', timeLeftMs: 154200, roundId: 7 }),
      { type: 'phase', phase: 'playing', timeLeftMs: 154200, roundId: 7 },
    ],
    [env('phase', { phase: 'results', roundId: 7 }), { type: 'phase', phase: 'results', roundId: 7 }],
    [env('to_player', { slot: 2, payload: { task: 3 } }), { type: 'to_player', slot: 2, payload: { task: 3 } }],
    [env('broadcast', { payload: { banner: 'go' } }), { type: 'broadcast', payload: { banner: 'go' } }],
  ])('parses %j', (envelope, expected) => {
    expect(parseHostMessage(envelope)).toEqual({ ok: true, value: expected });
  });

  it('drops unknown fields and ignores a slot on non-kick commands', () => {
    expect(parseHostMessage(env('host_command', { command: 'pause', slot: 2, extra: 1 }))).toEqual({
      ok: true,
      value: { type: 'host_command', command: 'pause' },
    });
  });

  it('drops an unknown type', () => {
    expectFailure(parseHostMessage(env('join', { playerToken: TOKEN })), 'unknown_type');
  });

  it.each([{}, { hostToken: 'short' }, { hostToken: `${TOKEN}!` }, { hostToken: 'x'.repeat(129) }])(
    'rejects resume %j as auth_failed',
    (data) => {
      expectFailure(parseHostMessage(env('resume', data)), 'auth_failed');
    },
  );

  it.each([{}, { gameId: '' }, { gameId: 'Bad Id' }])('rejects select_game %j', (data) => {
    expectFailure(parseHostMessage(env('select_game', data)), 'invalid_input', /gameId/);
  });

  it('answers an unknown host command with not_authorized', () => {
    expectFailure(parseHostMessage(env('host_command', { command: 'explode' })), 'not_authorized');
  });

  it.each([{ command: 'kick' }, { command: 'kick', slot: 0 }, { command: 'kick', slot: 9 }, { command: 'kick', slot: 1.5 }])(
    'rejects kick %j without a valid slot',
    (data) => {
      expectFailure(parseHostMessage(env('host_command', data)), 'invalid_input', /slot/);
    },
  );

  it.each([
    [{ phase: 'lobby', roundId: 1 }, /phase/],
    [{ phase: 'playing' }, /roundId/],
    [{ phase: 'playing', roundId: -1 }, /roundId/],
    [{ phase: 'playing', roundId: 1, timeLeftMs: -5 }, /timeLeftMs/],
    [{ phase: 'playing', roundId: 1, timeLeftMs: '5' }, /timeLeftMs/],
  ])('rejects phase %j', (data, pattern) => {
    expectFailure(parseHostMessage(env('phase', data)), 'invalid_input', pattern);
  });

  it.each([
    [{ payload: {} }, /slot/],
    [{ slot: 1 }, /payload/],
    [{ slot: 1, payload: [1] }, /payload/],
  ])('rejects to_player %j', (data, pattern) => {
    expectFailure(parseHostMessage(env('to_player', data)), 'invalid_input', pattern);
  });
});

describe('parseControllerMessage', () => {
  it('parses join', () => {
    expect(parseControllerMessage(env('join', { playerToken: TOKEN, appVersion: '0.1.0' }))).toEqual({
      ok: true,
      value: { type: 'join', playerToken: TOKEN, appVersion: '0.1.0' },
    });
  });

  it('parses input with the sequence from the envelope', () => {
    const result = parseControllerMessage(env('input', { axes: { steer: 0.5 }, buttons: { fire: true } }, 12));
    expect(result).toEqual({
      ok: true,
      value: { type: 'input', seq: 12, axes: { steer: 0.5 }, buttons: { fire: true } },
    });
  });

  it('parses custom and leave', () => {
    expect(parseControllerMessage(env('custom', { payload: { tap: [1, 2] } }))).toEqual({
      ok: true,
      value: { type: 'custom', payload: { tap: [1, 2] } },
    });
    expect(parseControllerMessage(env('leave', {}))).toEqual({ ok: true, value: { type: 'leave' } });
  });

  it('drops an unknown type, including host-only types', () => {
    expectFailure(parseControllerMessage(env('host_command', { command: 'start' })), 'unknown_type');
  });

  it.each([{ appVersion: '1' }, { playerToken: 'nope', appVersion: '1' }])('rejects join %j as auth_failed', (data) => {
    expectFailure(parseControllerMessage(env('join', data)), 'auth_failed');
  });

  it.each([{ playerToken: TOKEN }, { playerToken: TOKEN, appVersion: '' }, { playerToken: TOKEN, appVersion: 'x'.repeat(33) }])(
    'rejects join %j without a valid appVersion',
    (data) => {
      expectFailure(parseControllerMessage(env('join', data)), 'invalid_input', /appVersion/);
    },
  );

  it('rejects input without an envelope sequence', () => {
    expectFailure(parseControllerMessage(env('input', { axes: {} })), 'invalid_input', /seq/);
  });

  it('rejects input with invalid values', () => {
    expectFailure(parseControllerMessage(env('input', { axes: { steer: 2 } }, 1)), 'invalid_input', /steer/);
  });

  it('rejects a custom payload that is not an object', () => {
    expectFailure(parseControllerMessage(env('custom', { payload: 'x' })), 'invalid_input', /payload/);
  });

  it('rejects a custom payload over the custom limit', () => {
    const payload = { blob: 'x'.repeat(MAX_CUSTOM_PAYLOAD_BYTES) };
    expectFailure(parseControllerMessage(env('custom', { payload })), 'payload_too_large');
  });
});

describe('parseRoomToHost', () => {
  const slots = [
    { slot: 1, label: 'P1', color: 'red', connected: true, reserved: true },
    { slot: 2, label: 'P2', color: 'blue', connected: false, reserved: true },
    { slot: 3, label: 'P3', color: 'green', connected: false, reserved: false },
  ];

  it.each([
    [
      env('room_state', { code: 'K7M2Q', gameId: 'proszkowska-drift', phase: 'ready', roundId: 0, slots }),
      { type: 'room_state', code: 'K7M2Q', gameId: 'proszkowska-drift', phase: 'ready', roundId: 0, slots },
    ],
    [env('player_joined', { slot: 2, label: 'P2', color: 'blue' }), { type: 'player_joined', slot: 2, label: 'P2', color: 'blue' }],
    [env('player_left', { slot: 2, reason: 'kicked' }), { type: 'player_left', slot: 2, reason: 'kicked' }],
    [
      env('input', { slot: 1, seq: 4, axes: { steer: -1 }, buttons: {} }),
      { type: 'input', slot: 1, seq: 4, axes: { steer: -1 }, buttons: {} },
    ],
    [env('custom', { slot: 1, payload: { a: 1 } }), { type: 'custom', slot: 1, payload: { a: 1 } }],
    [env('host_command', { command: 'start', roundId: 7 }), { type: 'host_command', command: 'start', roundId: 7 }],
    [env('host_command', { command: 'kick', slot: 3 }), { type: 'host_command', command: 'kick', slot: 3 }],
    [
      env('host_denied', { command: 'start', code: 'no_players', message: 'No player is connected.' }),
      { type: 'host_denied', command: 'start', code: 'no_players', message: 'No player is connected.' },
    ],
    [
      env('host_denied', { command: 'kick', slot: 4, code: 'invalid_phase', message: 'x' }),
      { type: 'host_denied', command: 'kick', slot: 4, code: 'invalid_phase', message: 'x' },
    ],
  ])('parses %j', (envelope, expected) => {
    expect(parseRoomToHost(envelope)).toEqual({ ok: true, value: expected });
  });

  it.each([
    [env('room_state', { code: 'bad', gameId: 'proszkowska-drift', phase: 'ready', roundId: 0, slots }), /code/],
    [env('room_state', { code: 'K7M2Q', gameId: 'proszkowska-drift', phase: 'ready', roundId: 0, slots: [{ slot: 1 }] }), /label/],
    [
      env('room_state', {
        code: 'K7M2Q',
        gameId: 'proszkowska-drift',
        phase: 'ready',
        roundId: 0,
        slots: [{ slot: 1, label: 'P1', color: 'red', connected: false }],
      }),
      /reserved/,
    ],
    [env('room_state', { code: 'K7M2Q', gameId: 'proszkowska-drift', phase: 'ready', roundId: 0, slots: {} }), /slots/],
    [env('player_left', { slot: 2 }), /reason/],
    [env('input', { slot: 1, axes: {} }), /seq/],
    [env('host_denied', { command: 'start', code: 'kicked', message: 'x' }), /code/],
  ])('rejects %j', (envelope, pattern) => {
    expectFailure(parseRoomToHost(envelope), 'invalid_input', pattern);
  });

  it('drops an unknown type', () => {
    expectFailure(parseRoomToHost(env('welcome', {})), 'unknown_type');
  });
});

describe('parseRoomToController', () => {
  const game = { id: example.id, version: example.version, controller: example.controller };

  it.each([
    [
      env('welcome', { slot: 2, label: 'P2', color: 'blue', phase: 'ready', game }),
      { type: 'welcome', slot: 2, label: 'P2', color: 'blue', phase: 'ready', game },
    ],
    [env('game_changed', { game }), { type: 'game_changed', game }],
    [env('phase', { phase: 'paused', roundId: 3 }), { type: 'phase', phase: 'paused', roundId: 3 }],
    [env('feedback', { payload: { score: 710 } }), { type: 'feedback', payload: { score: 710 } }],
    [env('error', { code: 'room_full', message: 'No free slot.' }), { type: 'error', code: 'room_full', message: 'No free slot.' }],
  ])('parses %j', (envelope, expected) => {
    expect(parseRoomToController(envelope)).toEqual({ ok: true, value: expected });
  });

  it('rejects a welcome with an invalid controller definition', () => {
    const bad = { ...game, controller: { kind: 'voice' } };
    expectFailure(parseRoomToController(env('welcome', { slot: 1, label: 'P1', color: 'red', phase: 'ready', game: bad })), 'invalid_input', /controller/);
  });

  it('rejects an error with an unknown code', () => {
    expectFailure(parseRoomToController(env('error', { code: 'oops', message: 'x' })), 'invalid_input', /code/);
  });

  it('drops an unknown type', () => {
    expectFailure(parseRoomToController(env('room_state', {})), 'unknown_type');
  });
});

describe('encoding', () => {
  it('encodes a message with its fields as data', () => {
    const text = encodeMessage({ type: 'host_command', command: 'kick', slot: 3 });
    expect(JSON.parse(text)).toEqual({ v: 2, type: 'host_command', data: { command: 'kick', slot: 3 } });
  });

  it('encodes controller input with the sequence in the envelope, and parses it back', () => {
    const text = encodeControllerInput({ axes: { steer: 0.25 }, buttons: { fire: false } }, 9);
    expect(JSON.parse(text)).toEqual({ v: 2, type: 'input', seq: 9, data: { axes: { steer: 0.25 }, buttons: { fire: false } } });
    const frame = parseFrame(text);
    expect(frame.ok).toBe(true);
    if (frame.ok) {
      expect(parseControllerMessage(frame.value)).toEqual({
        ok: true,
        value: { type: 'input', seq: 9, axes: { steer: 0.25 }, buttons: { fire: false } },
      });
    }
  });
});
