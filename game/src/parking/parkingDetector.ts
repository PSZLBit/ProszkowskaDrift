/**
 * MFD parking detection helpers (D-38, softened by playtest D-42). Port of
 * `game/scripts/parking_detector.gd`.
 *
 * A task completes when all four car corners are inside the target rectangle
 * grown by the corner tolerance (boundary counts as inside) and the car speed
 * stays at or below 60 px/s, both continuously for 0.3 s. Any failed frame
 * resets the hold timer. Facing never gates completion; it only affects scoring.
 */
import { rectGrow, rotate, type Rect, type Size, type Vec2 } from '../geometry/geometry';

/** Parked speed threshold in px/s, from the car's speed. */
export const SPEED_MAX = 60;
/** Required continuous hold time in seconds. */
export const HOLD_SEC = 0.3;
/** Tolerance for float comparisons at the tolerance boundary. */
export const EPSILON = 0.001;
/**
 * Extra margin around the spot rectangle for the corner test, in pixels. The
 * 73.75 px car in a 96 px spot leaves ~11 px per side when aligned; coarse touch
 * controls need the slack so a visually-parked car completes.
 */
export const CORNER_TOLERANCE_PX = 8;

/** Corners of the car rectangle in world space. */
export function carCorners(pos: Vec2, rotationRad: number, size: Size): Vec2[] {
  const halfX = size.width / 2;
  const halfY = size.height / 2;
  const local: Vec2[] = [
    { x: -halfX, y: -halfY },
    { x: halfX, y: -halfY },
    { x: halfX, y: halfY },
    { x: -halfX, y: halfY },
  ];
  return local.map((point) => {
    const rotated = rotate(point, rotationRad);
    return { x: pos.x + rotated.x, y: pos.y + rotated.y };
  });
}

/**
 * True when every corner is inside `rect` grown by the corner tolerance. The
 * check is inclusive on all four edges.
 */
export function allInside(corners: readonly Vec2[], rect: Rect): boolean {
  const grown = rectGrow(rect, CORNER_TOLERANCE_PX);
  const minX = grown.x - EPSILON;
  const maxX = grown.x + grown.width + EPSILON;
  const minY = grown.y - EPSILON;
  const maxY = grown.y + grown.height + EPSILON;
  return corners.every(
    (corner) => corner.x >= minX && corner.x <= maxX && corner.y >= minY && corner.y <= maxY,
  );
}

export function speedOk(speed: number): boolean {
  return speed <= SPEED_MAX + EPSILON;
}

/** Smallest angle difference in degrees, 0-180. */
export function angleDiffDeg(carDeg: number, spotDeg: number): number {
  // Wrap the raw difference into [-180, 180), then take the absolute value.
  const raw = carDeg - spotDeg;
  const wrapped = (((raw + 180) % 360) + 360) % 360 - 180;
  return Math.abs(wrapped);
}

/**
 * Tracks one continuous hold window. `update` returns true once the hold is
 * satisfied. Any failed frame resets the timer to zero; the caller latches
 * completion so a task completes exactly once.
 */
export class Hold {
  heldSec = 0;

  update(deltaSec: number, inside: boolean, slow: boolean): boolean {
    if (inside && slow) {
      this.heldSec += deltaSec;
    } else {
      this.heldSec = 0;
    }
    return this.heldSec >= HOLD_SEC;
  }

  reset(): void {
    this.heldSec = 0;
  }
}
