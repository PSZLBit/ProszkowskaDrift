/** Capped exponential reconnect delay: 0.5 s doubling to 8 s, ±20 % jitter (D-60). */
export class Backoff {
  private attempt = 0;
  private readonly baseMs: number;
  private readonly maxMs: number;
  private readonly jitter: number;
  private readonly random: () => number;

  constructor(options: { baseMs?: number; maxMs?: number; jitter?: number; random?: () => number } = {}) {
    this.baseMs = options.baseMs ?? 500;
    this.maxMs = options.maxMs ?? 8000;
    this.jitter = options.jitter ?? 0.2;
    this.random = options.random ?? Math.random;
  }

  next(): number {
    const delay = Math.min(this.maxMs, this.baseMs * 2 ** this.attempt);
    this.attempt += 1;
    return delay * (1 + this.jitter * (2 * this.random() - 1));
  }

  reset(): void {
    this.attempt = 0;
  }
}
