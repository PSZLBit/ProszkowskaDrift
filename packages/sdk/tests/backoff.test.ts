import { describe, expect, it } from 'vitest';
import { Backoff } from '../src/backoff';

describe('Backoff', () => {
  it('doubles from 0.5 s up to the 8 s cap', () => {
    const backoff = new Backoff({ random: () => 0.5 });
    expect(Array.from({ length: 7 }, () => backoff.next())).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000]);
  });

  it('adds up to ±20 % jitter', () => {
    expect(new Backoff({ random: () => 0 }).next()).toBe(400);
    expect(new Backoff({ random: () => 0.999999 }).next()).toBeCloseTo(600, 0);
  });

  it('starts over after a reset', () => {
    const backoff = new Backoff({ random: () => 0.5 });
    backoff.next();
    backoff.next();
    backoff.reset();
    expect(backoff.next()).toBe(500);
  });
});
