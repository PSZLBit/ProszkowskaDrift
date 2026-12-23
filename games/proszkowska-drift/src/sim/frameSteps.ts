/**
 * Splits a display frame into simulation steps, so the round and the cars
 * follow real time at any frame rate (#143). A slow frame runs several short
 * steps, because one long step could move a car through a wall.
 */

/** Longest simulation step. */
export const MAX_STEP_MS = 100;

/** Time beyond this in one frame is dropped: the page was stalled, not slow. */
export const MAX_FRAME_MS = 1000;

/** The simulation steps, in seconds, for a frame that took `elapsedMs`. */
export function frameSteps(elapsedMs: number): number[] {
  const steps: number[] = [];
  let left = Math.min(elapsedMs, MAX_FRAME_MS);
  while (left > 0) {
    const step = Math.min(left, MAX_STEP_MS);
    steps.push(step / 1000);
    left -= step;
  }
  return steps;
}
