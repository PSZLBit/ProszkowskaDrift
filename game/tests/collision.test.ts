import { describe, expect, it } from 'vitest';
import { carOverlapsAny, carOverlapsRect } from '../src/sim/collision';
import { CAR_SIZE } from '../src/map/mfdMap';

const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

describe('oriented car vs axis-aligned rectangle', () => {
  it('detects an overlap for an aligned car', () => {
    expect(carOverlapsRect({ x: 400, y: 400 }, 0, CAR_SIZE, rect(430, 380, 50, 50))).toBe(true);
  });

  it('does not overlap a rectangle beyond the car', () => {
    expect(carOverlapsRect({ x: 400, y: 400 }, 0, CAR_SIZE, rect(500, 400, 10, 10))).toBe(false);
  });

  it('a 90 degree car is narrower in x, so it clears a rectangle that an aligned car hits', () => {
    const target = rect(420, 380, 10, 10);
    expect(carOverlapsRect({ x: 400, y: 400 }, 0, CAR_SIZE, target)).toBe(true);
    expect(carOverlapsRect({ x: 400, y: 400 }, Math.PI / 2, CAR_SIZE, target)).toBe(false);
  });

  it('edges that only touch do not count as overlap', () => {
    // Car right edge at x = 400 + 36.875 = 436.875.
    expect(carOverlapsRect({ x: 400, y: 400 }, 0, CAR_SIZE, rect(436.875, 380, 20, 50))).toBe(false);
  });

  it('carOverlapsAny checks every rectangle', () => {
    const walls = [rect(0, 0, 10, 10), rect(430, 380, 50, 50)];
    expect(carOverlapsAny({ x: 400, y: 400 }, 0, CAR_SIZE, walls)).toBe(true);
    expect(carOverlapsAny({ x: 800, y: 400 }, 0, CAR_SIZE, walls)).toBe(false);
  });
});
