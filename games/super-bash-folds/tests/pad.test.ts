import { describe, expect, it } from 'vitest';
import { stickValue } from '../src/pad/padState';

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
