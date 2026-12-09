/**
 * MFD map data for proszkowska-mfd-1 (D-38). Port of the parts of
 * `game/scripts/mfd_map.gd` used by task and scoring logic so far. Coordinates
 * are viewport pixels, origin top-left. The single implementation source is
 * documentation/02-game-domain/game-design.md ("MFD Baseline"). Logic must read
 * coordinates from here and must not hard-code them.
 */
import { rectFromCenter, type Rect, type Size, type Vec2 } from '../geometry/geometry';

export const MAP_VERSION = 'proszkowska-mfd-1';

/** Player car collision rectangle, in pixels. */
export const CAR_SIZE: Size = { width: 73.75, height: 32.5 };

export interface Spot {
  label: string;
  center: Vec2;
  size: Size;
  facingDeg: number;
}

/** Parking bays: 96x144 px, preferred facing north (-90 degrees). */
export const SPOTS: readonly Spot[] = [
  { label: 'A-01', center: { x: 384, y: 540 }, size: { width: 96, height: 144 }, facingDeg: -90 },
  { label: 'A-02', center: { x: 768, y: 540 }, size: { width: 96, height: 144 }, facingDeg: -90 },
  { label: 'A-03', center: { x: 1152, y: 540 }, size: { width: 96, height: 144 }, facingDeg: -90 },
  { label: 'A-04', center: { x: 1536, y: 540 }, size: { width: 96, height: 144 }, facingDeg: -90 },
];

export function spotCount(): number {
  return SPOTS.length;
}

/** Spot by index, wrapping around the list (GDScript `posmod`). */
export function getSpot(index: number): Spot {
  const count = SPOTS.length;
  const wrapped = ((index % count) + count) % count;
  return SPOTS[wrapped] as Spot;
}

export function spotRect(index: number): Rect {
  const spot = getSpot(index);
  return rectFromCenter(spot.center, spot.size);
}

export function spotLabel(index: number): string {
  return getSpot(index).label;
}

export function spotFacingDeg(index: number): number {
  return getSpot(index).facingDeg;
}
