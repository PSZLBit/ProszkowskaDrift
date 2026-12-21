import { describe, expect, it } from 'vitest';
import { fight, soldiersDuring } from '../../src/sim/battle';
import { seeded } from '../random';

describe('fight', () => {
  it('always has one winner with a sensible number of survivors', () => {
    const random = seeded(7);
    for (let i = 0; i < 5000; i += 1) {
      const armies: [number, number] = [1 + Math.floor(random() * 999), 1 + Math.floor(random() * 999)];
      const { winner, survivors } = fight(armies, random);
      expect([0, 1]).toContain(winner);
      expect(Number.isInteger(survivors)).toBe(true);
      expect(survivors).toBeGreaterThanOrEqual(1);
      expect(survivors).toBeLessThanOrEqual(armies[winner]);
    }
  });

  it('lets an army that is 20% larger win every time', () => {
    const random = seeded(3);
    for (let i = 0; i < 2000; i += 1) {
      expect(fight([120, 100], random).winner).toBe(0);
      expect(fight([100, 120], random).winner).toBe(1);
    }
  });

  it('gives equal armies even chances and lets a slightly smaller one win sometimes', () => {
    const random = seeded(11);
    const wins = (armies: [number, number]) =>
      Array.from({ length: 4000 }, () => fight(armies, random).winner).filter((winner) => winner === 0).length / 4000;
    expect(wins([200, 200])).toBeGreaterThan(0.46);
    expect(wins([200, 200])).toBeLessThan(0.54);
    expect(wins([190, 200])).toBeGreaterThan(0.1);
    expect(wins([190, 200])).toBeLessThan(0.45);
  });

  it('tosses a coin when both strengths are equal', () => {
    const draws = (last: number) => {
      const values = [0.5, 0.5, last];
      return () => values.shift()!;
    };
    expect(fight([50, 50], draws(0.2))).toEqual({ winner: 0, survivors: 1 });
    expect(fight([50, 50], draws(0.8))).toEqual({ winner: 1, survivors: 1 });
  });
});

describe('soldiersDuring', () => {
  it('goes from the full armies to the outcome and never grows', () => {
    const outcome = { winner: 1, survivors: 40 } as const;
    expect(soldiersDuring([80, 100], outcome, 0)).toEqual([80, 100]);
    expect(soldiersDuring([80, 100], outcome, 1)).toEqual([0, 40]);
    let previous = [80, 100];
    for (let t = 0; t <= 1; t += 0.05) {
      const now = soldiersDuring([80, 100], outcome, t);
      expect(now[0]).toBeLessThanOrEqual(previous[0]!);
      expect(now[1]).toBeLessThanOrEqual(previous[1]!);
      if (t < 0.95) expect(now[0]).toBeGreaterThan(0);
      previous = now;
    }
  });
});
