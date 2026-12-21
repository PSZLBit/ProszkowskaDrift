import { describe, expect, it } from 'vitest';
import { BEST_MAX, BEST_MIN, createCourse, gateAt, ROWS, type Course } from '../../src/sim/course';
import { applyGate, gateLabel, isHarmful, START_SOLDIERS } from '../../src/sim/gates';
import { seeded } from '../random';

const SEEDS = Array.from({ length: 1000 }, (_, seed) => seed);

/** Follows the best gate of each row. */
function bestPath(course: Course): { lanes: number[]; soldiers: number } {
  let soldiers = START_SOLDIERS;
  const lanes = course.map((row) => {
    const results = row.map((gate) => applyGate(soldiers, gate));
    const best = Math.max(...results);
    expect(results.filter((result) => result === best)).toHaveLength(1);
    expect(best).toBeGreaterThan(soldiers);
    soldiers = best;
    return results.indexOf(best);
  });
  return { lanes, soldiers };
}

describe('createCourse', () => {
  it('follows the course rules for 1000 seeds', () => {
    for (const seed of SEEDS) {
      const course = createCourse(seeded(seed));
      expect(course).toHaveLength(ROWS);
      for (const row of course) {
        expect(row).toHaveLength(3);
        expect(row.some(isHarmful)).toBe(true);
        expect(new Set(row.map(gateLabel)).size).toBe(3);
        for (const { op, value } of row) {
          expect(Number.isInteger(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(op === 'multiply' || op === 'divide' ? 2 : 1);
          if (op === 'multiply' || op === 'divide') expect(value).toBeLessThanOrEqual(4);
        }
      }
      const { lanes, soldiers } = bestPath(course);
      expect(soldiers).toBeGreaterThanOrEqual(BEST_MIN);
      expect(soldiers).toBeLessThanOrEqual(BEST_MAX);
      lanes.forEach((lane, row) => expect(lane === lanes[row - 1] && lane === lanes[row - 2]).toBe(false));
    }
  });

  it('draws different gates and values each time', () => {
    const courses = SEEDS.map((seed) => createCourse(seeded(seed)));
    expect(new Set(courses.map((course) => JSON.stringify(course))).size).toBe(SEEDS.length);
    const labels = new Set(courses.flat(2).map(gateLabel));
    for (const label of ['×2', '×3', '×4', '÷2', '÷3', '÷4']) expect(labels).toContain(label);
    expect([...labels].filter((label) => label.startsWith('+')).length).toBeGreaterThan(50);
    expect([...labels].filter((label) => label.startsWith('−')).length).toBeGreaterThan(50);
  });

  it('mirrors the lanes for the second army', () => {
    const course = createCourse(seeded(1));
    for (const lane of [0, 1, 2] as const) {
      expect(gateAt(course, 0, 3, lane)).toBe(course[3]![lane]);
      expect(gateAt(course, 1, 3, lane)).toBe(course[3]![2 - lane]);
    }
  });
});
