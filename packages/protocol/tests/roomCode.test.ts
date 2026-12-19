import { describe, expect, it } from 'vitest';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, generateRoomCode, isRoomCode } from '../src/index';

describe('isRoomCode', () => {
  it.each(['K7M2Q', 'ABCDE', '23456'])('accepts %s', (code) => {
    expect(isRoomCode(code)).toBe(true);
  });

  it.each(['', 'K7M2', 'K7M2QQ', 'k7m2q', 'K7M2O', 'K7M2I', 'K7M21', 'K7M20', 'K7 2Q'])(
    'rejects %j',
    (code) => {
      expect(isRoomCode(code)).toBe(false);
    },
  );

  it('has no ambiguous characters in the alphabet', () => {
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[01IOL]/);
  });
});

describe('generateRoomCode', () => {
  it('builds a code from the injected random source', () => {
    const indexes = [0, 1, 2, 3, ROOM_CODE_ALPHABET.length - 1];
    let call = 0;
    const code = generateRoomCode((max) => {
      expect(max).toBe(ROOM_CODE_ALPHABET.length);
      return indexes[call++] ?? 0;
    });
    expect(code).toBe(`ABCD${ROOM_CODE_ALPHABET.at(-1)}`);
  });

  it('always produces a valid code', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode((max) => Math.floor(Math.random() * max));
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect(isRoomCode(code)).toBe(true);
    }
  });

  it('rejects a random source that returns an out-of-range index', () => {
    expect(() => generateRoomCode(() => ROOM_CODE_ALPHABET.length)).toThrow(RangeError);
    expect(() => generateRoomCode(() => -1)).toThrow(RangeError);
    expect(() => generateRoomCode(() => 0.5)).toThrow(RangeError);
  });
});
