import { describe, expect, it } from 'vitest';
import { CAR_SIZE, spotRect } from '../src/map/mfdMap';
import {
  CORNER_TOLERANCE_PX,
  HOLD_SEC,
  Hold,
  SPEED_MAX,
  allInside,
  angleDiffDeg,
  carCorners,
  speedOk,
} from '../src/parking/parkingDetector';
import type { Vec2 } from '../src/geometry/geometry';

const rect = { x: 336, y: 468, width: 96, height: 144 };
const deg = (d: number) => (d * Math.PI) / 180;

describe('parking detection corners and tolerance', () => {
  it('a centered car is inside the spot', () => {
    expect(allInside(carCorners({ x: 384, y: 540 }, deg(-90), CAR_SIZE), rect)).toBe(true);
  });

  it('a car in another spot is outside', () => {
    expect(allInside(carCorners({ x: 900, y: 540 }, deg(-90), CAR_SIZE), rect)).toBe(false);
  });

  it('a corner outside the spot fails the check', () => {
    expect(allInside(carCorners({ x: 444, y: 540 }, deg(-90), CAR_SIZE), rect)).toBe(false);
  });

  it('the boundary counts as inside on all four edges', () => {
    const edge: Vec2[] = [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ];
    expect(allInside(edge, rect)).toBe(true);
  });

  it('a corner within the tolerance outside counts as inside', () => {
    const corners: Vec2[] = [
      { x: rect.x - CORNER_TOLERANCE_PX, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ];
    expect(allInside(corners, rect)).toBe(true);
  });

  it('a corner past the tolerance outside fails the check', () => {
    const corners: Vec2[] = [
      { x: rect.x - CORNER_TOLERANCE_PX - 1, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ];
    expect(allInside(corners, rect)).toBe(false);
  });
});

describe('speed gate and facing', () => {
  it('passes up to 60 px/s and fails above', () => {
    expect(SPEED_MAX).toBe(60);
    expect(speedOk(0)).toBe(true);
    expect(speedOk(60)).toBe(true);
    expect(speedOk(61)).toBe(false);
  });

  it('angle difference is zero when aligned and 180 when opposite', () => {
    expect(angleDiffDeg(-90, -90)).toBe(0);
    expect(angleDiffDeg(90, -90)).toBe(180);
  });

  it('angle difference uses the shortest way around', () => {
    expect(angleDiffDeg(170, -170)).toBe(20);
  });
});

describe('Hold timer', () => {
  it('requires 0.3 s of continuous hold', () => {
    expect(HOLD_SEC).toBe(0.3);
    const hold = new Hold();
    expect(hold.update(0.15, true, true)).toBe(false);
    expect(hold.update(0.15, true, true)).toBe(true);
  });

  it('a failed frame resets the timer', () => {
    const hold = new Hold();
    hold.update(0.2, true, true);
    hold.update(0.1, false, true);
    expect(hold.update(0.2, true, true)).toBe(false);
  });

  it('a slow failure also resets the timer', () => {
    const hold = new Hold();
    hold.update(0.2, true, true);
    expect(hold.update(0.2, true, false)).toBe(false);
  });
});

// Keeps the spot helper imported and checked against the detector fixture.
describe('spot fixture', () => {
  it('matches the detector test rectangle', () => {
    expect(spotRect(0)).toEqual(rect);
  });
});
