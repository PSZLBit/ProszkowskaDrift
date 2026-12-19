/**
 * Per-slot input limits. Port of `server/internal/validation` (Sequence,
 * RateLimiter). Times are milliseconds from the injected clock.
 */

/** Tracks the last accepted input sequence of one slot. */
export class Sequence {
  private last = 0;
  private seen = false;

  /** Accepts a value newer than the last accepted one; the first is always accepted. */
  accept(seq: number): boolean {
    if (this.seen && seq <= this.last) {
      return false;
    }
    this.last = seq;
    this.seen = true;
    return true;
  }

  reset(): void {
    this.last = 0;
    this.seen = false;
  }
}

/** Allows at most `limit` events in any sliding window of `windowMs`. */
export class RateLimiter {
  private times: number[] = [];

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Records `now` and reports whether the event is within the limit. */
  allow(now: number): boolean {
    if (this.limit <= 0) {
      return false;
    }
    this.times = this.times.filter((time) => now - time < this.windowMs);
    if (this.times.length >= this.limit) {
      return false;
    }
    this.times.push(now);
    return true;
  }

  reset(): void {
    this.times = [];
  }
}
