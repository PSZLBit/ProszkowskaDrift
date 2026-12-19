/**
 * Visual layout of proszkowska-mfd-1 on the 48 px grid. Port of the layout rules
 * in `game/scripts/mfd_tilemap.gd`, as plain data for the renderer. The layout is
 * visual only: detection and collisions use the rectangles in mfdMap.ts.
 */
import { spotRect } from '../map/mfdMap';
import type { Rect } from '../geometry/geometry';

export const TILE = 48;
export const MAP_COLS = 40;
export const MAP_ROWS = 22;
/** Vertical offset of the tile grid (the Godot TileMapLayer sits at y = 12). */
export const MAP_OFFSET_Y = 12;

const RING_WIDTH = 2;
const GRASS_ISLANDS = [
  { x: 2, y: 2 },
  { x: 36, y: 2 },
  { x: 2, y: 18 },
  { x: 36, y: 18 },
];

export type CellKind = 'grass_a' | 'grass_b' | 'kerb' | 'ring' | 'lot_a' | 'lot_b';

export interface Cell {
  x: number;
  y: number;
}

function isGrass(x: number, y: number): boolean {
  return GRASS_ISLANDS.some((island) => x >= island.x && x < island.x + 2 && y >= island.y && y < island.y + 2);
}

function isBorder(x: number, y: number): boolean {
  return x === 0 || y === 0 || x === MAP_COLS - 1 || y === MAP_ROWS - 1;
}

function isRing(x: number, y: number): boolean {
  const edge = Math.min(
    Math.min(x, MAP_COLS - 1 - x),
    Math.min(y, MAP_ROWS - 1 - y),
  );
  return edge >= 1 && edge <= RING_WIDTH;
}

/** Ground kind for one grid cell, in the order the Godot tilemap applies. */
export function cellKind(x: number, y: number): CellKind {
  if (isGrass(x, y)) {
    return (x + y) % 2 === 0 ? 'grass_a' : 'grass_b';
  }
  if (isBorder(x, y)) {
    return 'kerb';
  }
  if (isRing(x, y)) {
    return 'ring';
  }
  return (x * 5 + y * 3) % 7 === 0 ? 'lot_b' : 'lot_a';
}

export interface BayCell extends Cell {
  /** Atlas row in the bay design (top row 2, repeated bottom row 3). */
  row: number;
  /** Atlas column in the bay design. */
  column: number;
}

export interface BayLayout {
  origin: Cell;
  baseColumn: number;
  cells: BayCell[];
}

/**
 * The 2x3 bay painted over a spot. The origin is floored to the grid. The rect
 * is authoritative for detection, so the art can sit up to half a cell off.
 * Even spots use design A (columns 0-1), odd spots design B (columns 2-3).
 */
export function bayCells(spotIndex: number): BayLayout {
  const rect: Rect = spotRect(spotIndex);
  const origin = {
    x: Math.floor(rect.x / TILE),
    y: Math.floor((rect.y - MAP_OFFSET_Y) / TILE),
  };
  const baseColumn = spotIndex % 2 === 0 ? 0 : 2;
  const cells: BayCell[] = [];
  for (let dy = 0; dy < 3; dy++) {
    const row = dy === 0 ? 2 : 3;
    for (let dx = 0; dx < 2; dx++) {
      cells.push({ x: origin.x + dx, y: origin.y + dy, row, column: baseColumn + dx });
    }
  }
  return { origin, baseColumn, cells };
}

/** Grid cells covered by one speed-bump strip, floored to the grid. */
export function bumpCells(bump: Rect): Cell[] {
  const x0 = Math.floor(bump.x / TILE);
  const x1 = Math.floor((bump.x + bump.width - 1) / TILE);
  const y0 = Math.floor((bump.y - MAP_OFFSET_Y) / TILE);
  const y1 = Math.floor((bump.y + bump.height - 1 - MAP_OFFSET_Y) / TILE);
  const cells: Cell[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      cells.push({ x, y });
    }
  }
  return cells;
}
