import { describe, expect, it } from 'vitest';
import { bayCells, bumpCells, cellKind, MAP_COLS, MAP_ROWS, TILE } from '../src/render/mfdLayout';
import { SPEED_BUMPS, SPOTS, ENVIRONMENT_RECTS, PLANTER_RECTS, SPAWNS } from '../src/map/mfdMap';

describe('MFD visual layout (D-38, D-40)', () => {
  it('uses the 40x22 grid of 48 px cells', () => {
    expect(MAP_COLS).toBe(40);
    expect(MAP_ROWS).toBe(22);
    expect(TILE).toBe(48);
  });

  it('paints the border as kerb, the ring road as ring, and the corner blocks as grass', () => {
    expect(cellKind(0, 0)).toBe('kerb');
    expect(cellKind(1, 1)).toBe('ring');
    expect(cellKind(5, 5)).toMatch(/^lot/);
    expect(cellKind(2, 2)).toMatch(/^grass/);
    expect(cellKind(3, 3)).toMatch(/^grass/);
    expect(cellKind(4, 2)).not.toMatch(/^grass/);
  });

  it('places each bay on the 2x3 cells that match the spot origin', () => {
    // A-01: x 336 / 48 = 7, y (468 - 12) / 48 floors to 9.
    const bay = bayCells(0);
    expect(bay.origin).toEqual({ x: 7, y: 9 });
    expect(bay.cells).toHaveLength(6);
    expect(bay.cells.map((c) => c.row)).toEqual([2, 2, 3, 3, 3, 3]);
  });

  it('gives the bay a second design on odd spots', () => {
    expect(bayCells(0).baseColumn).toBe(0);
    expect(bayCells(1).baseColumn).toBe(2);
  });

  it('covers each speed-bump strip with grid cells', () => {
    // Bump 0 is 432..528 x 924..1020: columns 9-10, rows 19-20 (4 cells).
    const cells = bumpCells(SPEED_BUMPS[0]!);
    expect(cells.map((c) => `${c.x},${c.y}`).sort()).toEqual(['10,19', '10,20', '9,19', '9,20'].sort());
  });

  it('keeps detection markers in step with the spot list, spawns, and planters', () => {
    expect(SPOTS).toHaveLength(4);
    expect(Object.keys(SPAWNS)).toEqual(['1', '2', '3', '4']);
    expect(PLANTER_RECTS).toHaveLength(2);
    expect(ENVIRONMENT_RECTS).toHaveLength(6);
  });
});
