import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUND_LENGTH_MS } from '../../src/round/roundClock';
import { MAX_ROUND_SECONDS, MIN_ROUND_SECONDS, roundLengthMs } from '../../src/host/roundLength';

describe('roundLengthMs', () => {
  it('defaults to the standard round without the option', () => {
    expect(roundLengthMs('')).toBe(DEFAULT_ROUND_LENGTH_MS);
    expect(roundLengthMs('?other=1')).toBe(DEFAULT_ROUND_LENGTH_MS);
  });

  it('reads roundSeconds in whole seconds', () => {
    expect(roundLengthMs('?roundSeconds=90')).toBe(90_000);
    expect(roundLengthMs('roundSeconds=45')).toBe(45_000);
  });

  it('clamps to the allowed range', () => {
    expect(roundLengthMs('?roundSeconds=1')).toBe(MIN_ROUND_SECONDS * 1000);
    expect(roundLengthMs('?roundSeconds=100000')).toBe(MAX_ROUND_SECONDS * 1000);
  });

  it.each(['abc', '', '12.5', '-3', '1e3'])('ignores the invalid value %j', (value) => {
    expect(roundLengthMs(`?roundSeconds=${value}`)).toBe(DEFAULT_ROUND_LENGTH_MS);
  });
});
