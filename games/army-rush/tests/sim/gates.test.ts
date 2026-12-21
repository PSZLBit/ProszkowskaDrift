import { describe, expect, it } from 'vitest';
import { applyGate, gateLabel, isHarmful } from '../../src/sim/gates';

describe('gates', () => {
  it('applies each kind and rounds a division down', () => {
    expect(applyGate(10, { op: 'add', value: 7 })).toBe(17);
    expect(applyGate(10, { op: 'subtract', value: 4 })).toBe(6);
    expect(applyGate(10, { op: 'multiply', value: 3 })).toBe(30);
    expect(applyGate(11, { op: 'divide', value: 3 })).toBe(3);
  });

  it('keeps an army between 1 and 999', () => {
    expect(applyGate(5, { op: 'subtract', value: 40 })).toBe(1);
    expect(applyGate(2, { op: 'divide', value: 4 })).toBe(1);
    expect(applyGate(500, { op: 'multiply', value: 4 })).toBe(999);
  });

  it('labels gates with their sign and marks the harmful kinds', () => {
    const gates = [
      { op: 'add', value: 7 },
      { op: 'subtract', value: 4 },
      { op: 'multiply', value: 3 },
      { op: 'divide', value: 2 },
    ] as const;
    expect(gates.map(gateLabel)).toEqual(['+7', '−4', '×3', '÷2']);
    expect(gates.map(isHarmful)).toEqual([false, true, false, true]);
  });
});
