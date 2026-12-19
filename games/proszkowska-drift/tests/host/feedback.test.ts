import { describe, expect, it } from 'vitest';
import {
  COLLISION_BUZZ_MS,
  CollisionThrottle,
  ordinal,
  parkedFeedback,
  rankFeedback,
  spotFeedback,
} from '../../src/host/feedback';

describe('feedback texts', () => {
  it('names the spot at round start', () => {
    expect(spotFeedback('A3')).toEqual({ status: 'Park in A3' });
  });

  it('shows the points and buzzes when parked', () => {
    expect(parkedFeedback(950)).toEqual({ status: 'Parked! +950', vibrate: [80, 40, 80, 40, 160] });
  });

  it('shows the rank and score at the results', () => {
    expect(rankFeedback(1, 1200)).toEqual({ status: '1st · 1200 pts' });
    expect(rankFeedback(4, 0)).toEqual({ status: '4th · 0 pts' });
  });

  it.each([
    [1, '1st'],
    [2, '2nd'],
    [3, '3rd'],
    [4, '4th'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [21, '21st'],
  ])('writes %i as %s', (n, text) => {
    expect(ordinal(n)).toBe(text);
  });
});

describe('CollisionThrottle', () => {
  it('lets one buzz per slot through each window', () => {
    const throttle = new CollisionThrottle();
    expect(throttle.allow(1, 1000)).toBe(true);
    expect(throttle.allow(1, 1000 + COLLISION_BUZZ_MS - 1)).toBe(false);
    expect(throttle.allow(2, 1100)).toBe(true);
    expect(throttle.allow(1, 1000 + COLLISION_BUZZ_MS)).toBe(true);
  });

  it('starts over after a reset', () => {
    const throttle = new CollisionThrottle();
    throttle.allow(1, 1000);
    throttle.reset();
    expect(throttle.allow(1, 1001)).toBe(true);
  });
});
