import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './constants';

const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

export function isRoomCode(value: string): boolean {
  return ROOM_CODE_PATTERN.test(value);
}

/**
 * Builds a room code. `randomInt(max)` must return an integer in `[0, max)`;
 * the Worker passes a `crypto.getRandomValues` source. Collisions are retried
 * by the caller.
 */
export function generateRoomCode(randomInt: (max: number) => number): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const index = randomInt(ROOM_CODE_ALPHABET.length);
    if (!Number.isInteger(index) || index < 0 || index >= ROOM_CODE_ALPHABET.length) {
      throw new RangeError(`random index out of range: ${index}`);
    }
    code += ROOM_CODE_ALPHABET.charAt(index);
  }
  return code;
}
