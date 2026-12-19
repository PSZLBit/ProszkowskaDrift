import { describe, expect, it, vi } from 'vitest';
import { Phase, RoundClock } from '../src/round/roundClock';

describe('RoundClock', () => {
  it('starts READY with the default 180 s round', () => {
    const clock = new RoundClock();
    expect(clock.phase).toBe(Phase.READY);
    expect(clock.remainingMs).toBe(180_000);
  });

  it('start moves to PLAYING and resets the remaining time', () => {
    const clock = new RoundClock(5_000);
    clock.start();
    expect(clock.phase).toBe(Phase.PLAYING);
    expect(clock.remainingMs).toBe(5_000);
  });

  it('start is ignored while PLAYING or PAUSED', () => {
    const clock = new RoundClock(5_000);
    clock.start();
    clock.tick(1);
    clock.start();
    expect(clock.remainingMs).toBe(4_000);
    clock.pause();
    clock.start();
    expect(clock.phase).toBe(Phase.PAUSED);
  });

  it('ticks down in milliseconds and ignores invalid deltas', () => {
    const clock = new RoundClock(5_000);
    clock.start();
    clock.tick(0.25);
    expect(clock.remainingMs).toBe(4_750);
    clock.tick(0);
    clock.tick(-1);
    clock.tick(Number.NaN);
    clock.tick(Number.POSITIVE_INFINITY);
    expect(clock.remainingMs).toBe(4_750);
  });

  it('keeps fractional milliseconds across ticks', () => {
    const clock = new RoundClock(1_000);
    clock.start();
    clock.tick(0.0004); // 0.4 ms accumulated, no whole ms yet
    clock.tick(0.0004); // 0.8 ms accumulated
    expect(clock.remainingMs).toBe(1_000);
    clock.tick(0.0004); // 1.2 ms accumulated -> 1 whole ms removed
    expect(clock.remainingMs).toBe(999);
  });

  it('does not tick while paused and resumes from the same value', () => {
    const clock = new RoundClock(5_000);
    clock.start();
    clock.tick(1);
    clock.pause();
    clock.tick(10);
    expect(clock.remainingMs).toBe(4_000);
    clock.resume();
    clock.tick(1);
    expect(clock.remainingMs).toBe(3_000);
  });

  it('pause and resume only apply in the matching phase', () => {
    const clock = new RoundClock(5_000);
    clock.pause();
    expect(clock.phase).toBe(Phase.READY);
    clock.resume();
    expect(clock.phase).toBe(Phase.READY);
  });

  it('expires at zero, emits finished once, and enters FINISHED', () => {
    const clock = new RoundClock(1_000);
    const onFinished = vi.fn();
    clock.onFinished = onFinished;
    clock.start();
    clock.tick(5);
    expect(clock.remainingMs).toBe(0);
    expect(clock.phase).toBe(Phase.FINISHED);
    expect(onFinished).toHaveBeenCalledTimes(1);
    clock.tick(1);
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it('configure sets the length and resets remaining only while not running', () => {
    const clock = new RoundClock(5_000);
    clock.configure(7_000);
    expect(clock.remainingMs).toBe(7_000);
    clock.start();
    clock.configure(9_000);
    expect(clock.roundLengthMs).toBe(9_000);
    expect(clock.remainingMs).toBe(7_000);
  });

  it('configure clamps the length to at least 1 ms', () => {
    const clock = new RoundClock(5_000);
    clock.configure(0);
    expect(clock.roundLengthMs).toBe(1);
    expect(clock.remainingMs).toBe(1);
  });

  it('reset returns to READY with the full length', () => {
    const clock = new RoundClock(5_000);
    clock.start();
    clock.tick(2);
    clock.reset();
    expect(clock.phase).toBe(Phase.READY);
    expect(clock.remainingMs).toBe(5_000);
  });

  it('showResults moves FINISHED or PLAYING to RESULTS only', () => {
    const clock = new RoundClock(1_000);
    clock.showResults();
    expect(clock.phase).toBe(Phase.READY);
    clock.start();
    clock.showResults();
    expect(clock.phase).toBe(Phase.RESULTS);
  });

  it('reports phase changes to a listener', () => {
    const clock = new RoundClock(1_000);
    const seen: Phase[] = [];
    clock.onPhaseChanged = (phase) => seen.push(phase);
    clock.start();
    clock.pause();
    clock.resume();
    clock.reset();
    expect(seen).toEqual([Phase.PLAYING, Phase.PAUSED, Phase.PLAYING, Phase.READY]);
  });
});
