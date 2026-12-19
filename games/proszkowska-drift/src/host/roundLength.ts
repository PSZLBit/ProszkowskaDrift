import { DEFAULT_ROUND_LENGTH_MS } from '../round/roundClock';

export const MIN_ROUND_SECONDS = 5;
export const MAX_ROUND_SECONDS = 600;

/**
 * Round length from the host page's `roundSeconds` query option (D-63), in
 * whole seconds, clamped to 5–600. Without a valid value the round is the
 * standard three minutes.
 */
export function roundLengthMs(search: string): number {
  const value = new URLSearchParams(search).get('roundSeconds');
  if (value === null || !/^\d+$/.test(value)) {
    return DEFAULT_ROUND_LENGTH_MS;
  }
  const seconds = Math.min(MAX_ROUND_SECONDS, Math.max(MIN_ROUND_SECONDS, Number(value)));
  return seconds * 1000;
}
