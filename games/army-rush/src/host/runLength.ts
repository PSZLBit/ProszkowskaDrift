const DEFAULT_SECONDS = 15;
const MIN_SECONDS = 5;
const MAX_SECONDS = 60;

/**
 * Length of one run from the host page's `roundSeconds` option (D-63), clamped
 * to 5–60 seconds; 15 seconds without a valid value.
 */
export function runLengthMs(search: string): number {
  const value = new URLSearchParams(search).get('roundSeconds');
  if (value === null || !/^\d+$/.test(value)) return DEFAULT_SECONDS * 1000;
  return Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Number(value))) * 1000;
}
