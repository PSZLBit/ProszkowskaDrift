import { MAX_PLAYER_NAME_LENGTH } from './constants';
import type { Json } from './json';

/**
 * A player's display name as the room stores it (D-65): without control,
 * format, and unpaired surrogate characters, with single spaces and trimmed
 * ends. `undefined` when no valid name of 1 to 12 code points is left; an
 * invalid name never rejects a message.
 */
export function normalizePlayerName(value: Json | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const name = value
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name.length > 0 && [...name].length <= MAX_PLAYER_NAME_LENGTH ? name : undefined;
}
