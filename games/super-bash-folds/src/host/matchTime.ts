const DEFAULT_SECONDS = 180;
const MIN_SECONDS = 5;
const MAX_SECONDS = 600;

/**
 * Match length from the host page's `roundSeconds` option (D-63), clamped to
 * 5–600 seconds; three minutes without a valid value. A tie goes to sudden death.
 */
export function matchSeconds(search: string): number {
  const value = new URLSearchParams(search).get('roundSeconds');
  if (value === null || !/^\d+$/.test(value)) return DEFAULT_SECONDS;
  return Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Number(value)));
}
