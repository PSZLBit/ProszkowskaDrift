import { describe, expect, it } from 'vitest';
import {
  FATAL_ERROR_CODES,
  isFatalError,
  parseEnvelope,
  parseInput,
  validateConfig,
  validateGameHello,
} from '../src/protocol/protocol';

describe('envelope parsing', () => {
  it('parses a valid envelope and keeps type and data', () => {
    const parsed = parseEnvelope(
      '{"v":1,"type":"input","data":{"slot":1,"seq":1,"steer":0.5,"throttle":1.0}}',
    );
    expect(parsed).toMatchObject({ ok: true, type: 'input' });
    if (!parsed.ok) throw new Error('unexpected');
    expect(parsed.data).toMatchObject({ slot: 1 });
  });

  it('rejects malformed JSON without marking it fatal', () => {
    const parsed = parseEnvelope('{not json');
    expect(parsed.ok).toBe(false);
    expect(parsed.ok === false && parsed.fatal).toBe(false);
  });

  it('rejects a bare input without an envelope as a fatal missing version', () => {
    const parsed = parseEnvelope('{"slot":1,"seq":1,"steer":0.5,"throttle":1.0}');
    expect(parsed.ok).toBe(false);
    expect(parsed.ok === false && parsed.fatal).toBe(true);
  });

  it('rejects an unsupported version as fatal', () => {
    const parsed = parseEnvelope('{"v":2,"type":"config","data":{}}');
    expect(parsed.ok).toBe(false);
    expect(parsed.ok === false && parsed.fatal).toBe(true);
  });

  it('rejects non-object data', () => {
    const parsed = parseEnvelope('{"v":1,"type":"config","data":[]}');
    expect(parsed.ok).toBe(false);
  });

  it('rejects a missing or empty message type', () => {
    expect(parseEnvelope('{"v":1,"data":{}}').ok).toBe(false);
    expect(parseEnvelope('{"v":1,"type":"","data":{}}').ok).toBe(false);
  });
});

describe('fatal error codes', () => {
  it('lists the three fatal codes', () => {
    expect([...FATAL_ERROR_CODES]).toEqual(['auth_failed', 'kicked', 'protocol_mismatch']);
    for (const code of FATAL_ERROR_CODES) {
      expect(isFatalError(code)).toBe(true);
    }
  });

  it('treats other codes as retryable', () => {
    expect(isFatalError('game_unavailable')).toBe(false);
    expect(isFatalError('')).toBe(false);
  });
});

describe('game_hello and config validation', () => {
  it('accepts a matching game_hello protocol version', () => {
    expect(validateGameHello({ protocolVersion: 1 }).ok).toBe(true);
  });

  it('rejects a mismatched game_hello version as fatal', () => {
    const result = validateGameHello({ protocolVersion: 2 });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.fatal).toBe(true);
  });

  it('accepts a valid config and keeps maxPlayers', () => {
    const result = validateConfig({ roundDurationMs: 180_000, tasksPerPlayer: 1, maxPlayers: 4 });
    expect(result).toMatchObject({ ok: true, maxPlayers: 4, roundDurationMs: 180_000 });
  });

  it('rejects a zero round duration and more than four players', () => {
    expect(validateConfig({ roundDurationMs: 0, tasksPerPlayer: 1, maxPlayers: 4 }).ok).toBe(false);
    expect(validateConfig({ roundDurationMs: 180_000, tasksPerPlayer: 1, maxPlayers: 5 }).ok).toBe(false);
  });
});

describe('input validation', () => {
  it('accepts a valid input and keeps slot, seq, and steer', () => {
    const result = parseInput({ slot: 1, seq: 0, steer: -0.5, throttle: 1.0 });
    expect(result).toMatchObject({ ok: true, slot: 1, seq: 0, steer: -0.5, throttle: 1 });
  });

  it('rejects a missing slot, a slot outside 1-4, and a missing sequence', () => {
    expect(parseInput({ seq: 1, steer: 0, throttle: 0 }).ok).toBe(false);
    expect(parseInput({ slot: 5, seq: 1, steer: 0, throttle: 0 }).ok).toBe(false);
    expect(parseInput({ slot: 1, steer: 0, throttle: 0 }).ok).toBe(false);
  });

  it('rejects non-numeric and non-finite axes', () => {
    expect(parseInput({ slot: 1, seq: 1, steer: 'left', throttle: 0 }).ok).toBe(false);
    expect(parseInput({ slot: 1, seq: 1, steer: 0, throttle: Number.POSITIVE_INFINITY }).ok).toBe(false);
  });

  it('clamps axes to [-1, 1]', () => {
    expect(parseInput({ slot: 1, seq: 1, steer: 2, throttle: -2 })).toMatchObject({ steer: 1, throttle: -1 });
  });

  it('treats missing or null axes as neutral', () => {
    expect(parseInput({ slot: 1, seq: 1 })).toMatchObject({ steer: 0, throttle: 0 });
    expect(parseInput({ slot: 1, seq: 1, steer: null, throttle: null })).toMatchObject({ steer: 0, throttle: 0 });
  });
});
