import { describe, expect, it } from 'vitest';
import { Crowd, crowdLayout, MAX_FIGURES } from '../src/view/crowd';

describe('crowdLayout', () => {
  it('keeps every figure inside the given size and apart from the others', () => {
    for (const count of [1, 10, 60, MAX_FIGURES]) {
      const { offsets, size } = crowdLayout(count, 110, 140);
      expect(offsets).toHaveLength(count);
      expect(size).toBeGreaterThan(0);
      for (const { x, y } of offsets) {
        expect(Math.abs(x)).toBeLessThanOrEqual(110);
        expect(Math.abs(y)).toBeLessThanOrEqual(140);
      }
      expect(new Set(offsets.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)).size).toBe(count);
    }
  });

  it('spreads a larger army over a larger area', () => {
    const width = (count: number) => Math.max(...crowdLayout(count, 110, 140).offsets.map(({ x }) => Math.abs(x)));
    expect(width(60)).toBeGreaterThan(width(10));
  });
});

describe('Crowd', () => {
  it('adds and removes figures, and caps how many are drawn', () => {
    const crowd = new Crowd();
    expect(crowd.resize(10, 110, 140)).toEqual([]);
    expect(crowd.figures).toHaveLength(10);
    expect(crowd.resize(4, 110, 140)).toHaveLength(6);
    expect(crowd.figures).toHaveLength(4);
    crowd.resize(999, 110, 140);
    expect(crowd.figures).toHaveLength(MAX_FIGURES);
  });

  it('reports no fallen figures when only the scale of a battle changes', () => {
    const crowd = new Crowd();
    crowd.resize(100, 110, 140);
    expect(crowd.resize(100, 110, 140, 38)).toEqual([]);
    expect(crowd.figures).toHaveLength(38);
    expect(crowd.resize(90, 110, 140, 34)).toHaveLength(4);
  });

  it('moves figures towards their place', () => {
    const crowd = new Crowd();
    crowd.resize(1, 110, 140);
    crowd.resize(40, 110, 140);
    const { offsets } = crowdLayout(40, 110, 140);
    for (let i = 0; i < 100; i += 1) crowd.update(16);
    crowd.figures.forEach(({ x, y }, index) => {
      expect(x).toBeCloseTo(offsets[index]!.x, 0);
      expect(y).toBeCloseTo(offsets[index]!.y, 0);
    });
  });
});
