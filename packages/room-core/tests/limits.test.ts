import { describe, expect, it } from 'vitest';
import { RateLimiter, Sequence } from '../src/index';

// Ported from server/internal/validation/validation_test.go. TestValidInput is
// covered by @pd/protocol (parseInputValues, validateInput).
// TestSequenceFirstValueCanBeNegative is dropped: protocol v2 rejects a
// negative envelope seq before it reaches the room.

describe('Sequence (TestSequence)', () => {
  it('accepts only newer values until reset', () => {
    const seq = new Sequence();
    expect(seq.accept(0)).toBe(true);
    expect(seq.accept(1)).toBe(true);
    expect(seq.accept(1)).toBe(false);
    expect(seq.accept(0)).toBe(false);
    expect(seq.accept(2)).toBe(true);

    seq.reset();
    expect(seq.accept(0)).toBe(true);
  });
});

describe('RateLimiter (TestRateLimiter)', () => {
  it('allows at most limit events in a sliding window', () => {
    let now = 1_000_000;
    const limiter = new RateLimiter(60, 1000);
    for (let i = 0; i < 60; i++) {
      expect(limiter.allow(now)).toBe(true);
    }
    expect(limiter.allow(now)).toBe(false);

    now += 500;
    expect(limiter.allow(now)).toBe(false);

    now += 500;
    expect(limiter.allow(now)).toBe(true);
  });

  it('is per instance (TestRateLimiterIsPerInstance)', () => {
    const first = new RateLimiter(1, 1000);
    const second = new RateLimiter(1, 1000);
    expect(first.allow(0)).toBe(true);
    expect(first.allow(0)).toBe(false);
    expect(second.allow(0)).toBe(true);
  });

  it('rejects everything with a non-positive limit and forgets the window on reset', () => {
    expect(new RateLimiter(0, 1000).allow(0)).toBe(false);
    const limiter = new RateLimiter(1, 1000);
    expect(limiter.allow(0)).toBe(true);
    limiter.reset();
    expect(limiter.allow(0)).toBe(true);
  });
});
