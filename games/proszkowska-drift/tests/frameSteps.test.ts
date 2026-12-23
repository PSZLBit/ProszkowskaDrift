import { describe, expect, it } from 'vitest';
import { RoundClock, Phase } from '../src/round/roundClock';
import { frameSteps, MAX_FRAME_MS, MAX_STEP_MS } from '../src/sim/frameSteps';

const sum = (steps: number[]) => steps.reduce((total, step) => total + step, 0);

describe('frameSteps', () => {
  it('runs one step for a normal frame', () => {
    expect(frameSteps(16)).toEqual([0.016]);
    expect(frameSteps(MAX_STEP_MS)).toEqual([MAX_STEP_MS / 1000]);
  });

  it('splits a slow frame into short steps that add up to the real time', () => {
    const steps = frameSteps(250);
    expect(steps).toHaveLength(3);
    expect(Math.max(...steps)).toBeLessThanOrEqual(MAX_STEP_MS / 1000);
    expect(sum(steps)).toBeCloseTo(0.25);
  });

  it('drops the time of a stall beyond the frame limit', () => {
    expect(sum(frameSteps(60_000))).toBeCloseTo(MAX_FRAME_MS / 1000);
  });

  it('runs no step without elapsed time', () => {
    expect(frameSteps(0)).toEqual([]);
    expect(frameSteps(-5)).toEqual([]);
  });

  it('ends a five-second round after five seconds at 4 FPS (#143)', () => {
    const clock = new RoundClock(5_000);
    clock.start();
    for (let elapsed = 0; elapsed < 5_000; elapsed += 250) {
      expect(clock.phase).toBe(Phase.PLAYING);
      for (const step of frameSteps(250)) clock.tick(step);
    }
    expect(clock.remainingMs).toBeLessThanOrEqual(1);
  });
});
