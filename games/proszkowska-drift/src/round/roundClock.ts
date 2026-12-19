/**
 * MFD round timer (D-38). Port of `game/scripts/round_clock.gd`.
 *
 * A dumb countdown owned by the round orchestration. The server sends the
 * round start, and the game config carries the round length; the clock never
 * starts, pauses, or resets itself on its own.
 */

export enum Phase {
  READY = 0,
  PLAYING = 1,
  PAUSED = 2,
  FINISHED = 3,
  RESULTS = 4,
}

export const DEFAULT_ROUND_LENGTH_MS = 180_000;

export class RoundClock {
  phase: Phase = Phase.READY;
  remainingMs: number;
  roundLengthMs: number;

  /** Called with the remaining time on every state change. */
  onTimeChanged: ((remainingMs: number) => void) | null = null;
  onPhaseChanged: ((phase: Phase) => void) | null = null;
  onFinished: (() => void) | null = null;

  private remainderMs = 0;

  constructor(roundLengthMs: number = DEFAULT_ROUND_LENGTH_MS) {
    this.roundLengthMs = Math.max(1, Math.trunc(roundLengthMs));
    this.remainingMs = this.roundLengthMs;
  }

  start(): void {
    if (this.phase === Phase.PLAYING || this.phase === Phase.PAUSED) {
      return;
    }
    this.remainingMs = this.roundLengthMs;
    this.remainderMs = 0;
    this.emitTime();
    this.setPhase(Phase.PLAYING);
  }

  /**
   * Applies the server config duration. While not running, the remaining time
   * follows the new length so the HUD shows the configured round.
   */
  configure(durationMs: number): void {
    this.roundLengthMs = Math.max(1, Math.trunc(durationMs));
    if (this.phase !== Phase.PLAYING && this.phase !== Phase.PAUSED) {
      this.remainingMs = this.roundLengthMs;
      this.remainderMs = 0;
      this.emitTime();
    }
  }

  pause(): void {
    if (this.phase === Phase.PLAYING) {
      this.setPhase(Phase.PAUSED);
    }
  }

  resume(): void {
    if (this.phase === Phase.PAUSED) {
      this.setPhase(Phase.PLAYING);
    }
  }

  reset(): void {
    this.remainingMs = this.roundLengthMs;
    this.remainderMs = 0;
    this.emitTime();
    this.setPhase(Phase.READY);
  }

  /**
   * Both the timer expiry and the all-completed early finish land here; the
   * round controller stops the clock first either way.
   */
  showResults(): void {
    if (this.phase === Phase.FINISHED || this.phase === Phase.PLAYING) {
      this.setPhase(Phase.RESULTS);
    }
  }

  /** Advances the clock by `deltaSeconds`. Invalid deltas are ignored. */
  tick(deltaSeconds: number): void {
    if (this.phase !== Phase.PLAYING) {
      return;
    }
    if (!(deltaSeconds > 0) || !Number.isFinite(deltaSeconds)) {
      return;
    }
    this.remainderMs += deltaSeconds * 1000;
    const whole = Math.trunc(this.remainderMs);
    this.remainderMs -= whole;
    this.remainingMs = Math.max(0, this.remainingMs - whole);
    this.emitTime();
    if (this.remainingMs <= 0) {
      this.remainingMs = 0;
      this.setPhase(Phase.FINISHED);
      this.onFinished?.();
    }
  }

  private emitTime(): void {
    this.onTimeChanged?.(this.remainingMs);
  }

  private setPhase(next: Phase): void {
    if (next === this.phase) {
      return;
    }
    this.phase = next;
    this.onPhaseChanged?.(next);
  }
}
