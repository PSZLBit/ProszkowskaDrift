import { expect, it } from 'vitest';
import { runLengthMs } from '../../src/host/runLength';

it('reads the length of a run from roundSeconds, within 5 to 60 seconds', () => {
  expect(runLengthMs('')).toBe(22_000);
  expect(runLengthMs('?roundSeconds=abc')).toBe(22_000);
  expect(runLengthMs('?roundSeconds=30')).toBe(30_000);
  expect(runLengthMs('?roundSeconds=1')).toBe(5_000);
  expect(runLengthMs('?roundSeconds=600')).toBe(60_000);
});
