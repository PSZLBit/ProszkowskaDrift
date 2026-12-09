/**
 * MFD map data for proszkowska-mfd-1 (D-38). Port of the parts of
 * `game/scripts/mfd_map.gd` used by task and scoring logic so far. Coordinates
 * are viewport pixels, origin top-left. The single implementation source is
 * documentation/02-game-domain/game-design.md ("MFD Baseline"). Logic must read
 * coordinates from here and must not hard-code them.
 */
import { rectFromCenter, rectHasPoint, type Rect, type Size, type Vec2 } from '../geometry/geometry';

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

/** Spawn points on the bottom road, facing north (D-38). */
export const SPAWNS: Readonly<Record<number, { pos: Vec2; facingDeg: number }>> = {
  1: { pos: { x: 672, y: 1000 }, facingDeg: -90 },
  2: { pos: { x: 864, y: 1000 }, facingDeg: -90 },
  3: { pos: { x: 1056, y: 1000 }, facingDeg: -90 },
  4: { pos: { x: 1248, y: 1000 }, facingDeg: -90 },
};

/** Static planter blocks (96x96). Centers match the Godot environment. */
export const PLANTER_RECTS: readonly Rect[] = [
  rectFromCenter({ x: 240, y: 540 }, { width: 96, height: 96 }),
  rectFromCenter({ x: 1680, y: 540 }, { width: 96, height: 96 }),
];

/** Boundary walls of the 1920x1080 play area (the Godot environment). */
export const BOUNDARY_WALL_RECTS: readonly Rect[] = [
  { x: 0, y: 0, width: 1920, height: 20 },
  { x: 0, y: 1060, width: 1920, height: 20 },
  { x: 0, y: 0, width: 20, height: 1080 },
  { x: 1900, y: 0, width: 20, height: 1080 },
];

/** Everything a car collides with: walls and planters. Bays and bumps are not solid. */
export const ENVIRONMENT_RECTS: readonly Rect[] = [...BOUNDARY_WALL_RECTS, ...PLANTER_RECTS];

/** Speed-bump strips on the ring road (D-41), three per side road. */
export const SPEED_BUMPS: readonly Rect[] = [
  { x: 432, y: 924, width: 96, height: 96 },
  { x: 912, y: 924, width: 96, height: 96 },
  { x: 1392, y: 924, width: 96, height: 96 },
  { x: 432, y: 60, width: 96, height: 96 },
  { x: 912, y: 60, width: 96, height: 96 },
  { x: 1392, y: 60, width: 96, height: 96 },
];

/** Speed above which entering a bump strip triggers the bump response (px/s). */
export const BUMP_TRIGGER_SPEED = 150;
/** Speed the car is slowed to on a fast bump entry (px/s). */
export const BUMP_SLOW_SPEED = 80;
/** Heading kick on a fast bump entry, in degrees; the side is random. */
export const BUMP_KICK_DEG = 12;

/** Index of the bump strip containing the point, or -1. */
export function bumpAt(pos: Vec2): number {
  return SPEED_BUMPS.findIndex((strip) => rectHasPoint(strip, pos));
}

/** Slot colors for beacons and HUD (matches the Godot SLOT_COLORS). */
export const SLOT_COLORS: Readonly<Record<number, number>> = {
  1: 0xff4040,
  2: 0x598cff,
  3: 0x59ff80,
  4: 0xffe64d,
};
