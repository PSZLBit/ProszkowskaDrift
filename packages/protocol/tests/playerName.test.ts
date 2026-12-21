import { describe, expect, it } from 'vitest';
import {
  MAX_PLAYER_NAME_LENGTH,
  normalizePlayerName,
  parseControllerMessage,
  parseRoomToController,
  parseRoomToHost,
  type Json,
} from '../src/index';
import example from './fixtures/proszkowska-drift.manifest.json';

const TOKEN = 'abcDEF123_-abcDEF123';

describe('normalizePlayerName', () => {
  it.each([
    ['Ana', 'Ana'],
    ['  Ana   Maria ', 'Ana Maria'],
    ['Zażółć', 'Zażółć'],
    // Control characters, a right-to-left override, and a zero-width space.
    ['A\u0000n\u0007a', 'Ana'],
    ['\u202eAna\u200b', 'Ana'],
    // An unpaired surrogate is not a character.
    ['Ana\ud83d', 'Ana'],
    // Plain text: the screens must not treat it as HTML.
    ['<b>Ana</b>', '<b>Ana</b>'],
    // Length counts code points, not UTF-16 units.
    ['x'.repeat(MAX_PLAYER_NAME_LENGTH), 'x'.repeat(MAX_PLAYER_NAME_LENGTH)],
    ['🚗'.repeat(MAX_PLAYER_NAME_LENGTH), '🚗'.repeat(MAX_PLAYER_NAME_LENGTH)],
  ])('normalizes %j', (value, expected) => {
    expect(normalizePlayerName(value)).toBe(expected);
  });

  it.each([[undefined], [null], [''], ['   '], ['\u200b\u0000'], ['x'.repeat(MAX_PLAYER_NAME_LENGTH + 1)], [42], [{}], [['Ana']]] as Array<[Json | undefined]>)(
    'has no name for %j',
    (value) => {
      expect(normalizePlayerName(value)).toBeUndefined();
    },
  );
});

describe('name fields (D-65)', () => {
  const join = { playerToken: TOKEN, appVersion: '1' };
  const player = { slot: 1, label: 'P1', color: 'red' };
  const game = { id: example.id, version: example.version, controller: example.controller };

  it('normalizes the name in a join', () => {
    expect(parseControllerMessage({ type: 'join', data: { ...join, name: ' Ana ' } })).toEqual({
      ok: true,
      value: { type: 'join', ...join, name: 'Ana' },
    });
  });

  it.each([[''], [7], ['x'.repeat(13)]])('accepts a join with the invalid name %j, without the name', (name) => {
    expect(parseControllerMessage({ type: 'join', data: { ...join, name } })).toEqual({ ok: true, value: { type: 'join', ...join } });
  });

  it('reads the name in player_joined, room_state slots, and welcome', () => {
    expect(parseRoomToHost({ type: 'player_joined', data: { ...player, name: 'Ana' } })).toMatchObject({ ok: true, value: { name: 'Ana' } });
    const slots = [{ ...player, name: 'Ana', connected: true, reserved: true }];
    expect(
      parseRoomToHost({ type: 'room_state', data: { code: 'K7M2Q', gameId: 'proszkowska-drift', phase: 'ready', roundId: 0, slots } }),
    ).toMatchObject({ ok: true, value: { slots } });
    expect(parseRoomToController({ type: 'welcome', data: { ...player, name: 'Ana', phase: 'ready', game } })).toMatchObject({
      ok: true,
      value: { name: 'Ana' },
    });
  });
});
