import { describe, expect, it } from 'vitest';
import { followOrigin, stickJumps, stickValue } from '../src/pad/padState';

describe('stickValue', () => {
  it('is neutral inside the dead zone', () => {
    expect(stickValue(5, 5, 100)).toEqual({ x: 0, y: 0 });
  });

  it('points up for a finger above the start and stays inside the unit circle', () => {
    expect(stickValue(0, -50, 100)).toEqual({ x: 0, y: 0.5 });
    expect(stickValue(300, 0, 100)).toEqual({ x: 1, y: 0 });
    const diagonal = stickValue(200, 200, 100);
    expect(diagonal).toEqual({ x: 0.71, y: -0.71 });
  });
});

describe('stickJumps', () => {
  it('jumps on a firm push up, also diagonally', () => {
    expect(stickJumps(false, { x: 0, y: 1 })).toBe(true);
    expect(stickJumps(false, { x: 0.71, y: 0.71 })).toBe(true);
    expect(stickJumps(false, { x: -0.71, y: 0.71 })).toBe(true);
  });

  it('leaves a gentle push up for aiming, and running does not jump', () => {
    expect(stickJumps(false, { x: 0, y: 0.7 })).toBe(false);
    expect(stickJumps(false, { x: 0.9, y: 0.43 })).toBe(false);
    expect(stickJumps(false, { x: 0, y: -1 })).toBe(false);
  });

  it('keeps the jump held until the stick is clearly lower, so it does not flicker', () => {
    expect(stickJumps(true, { x: 0, y: 0.55 })).toBe(true);
    expect(stickJumps(true, { x: 0, y: 0.4 })).toBe(false);
  });
});

describe('followOrigin', () => {
  it('stays while the finger is inside the stick', () => {
    expect(followOrigin({ x: 100, y: 100 }, { x: 150, y: 100 }, 80)).toEqual({ x: 100, y: 100 });
  });

  it('is pulled along behind a finger that leaves it, so moving back answers at once', () => {
    expect(followOrigin({ x: 100, y: 100 }, { x: 100, y: -100 }, 80)).toEqual({ x: 100, y: -20 });
  });
});
