import { describe, expect, it } from 'vitest';
import { matchSeconds } from '../../src/host/matchTime';

describe('matchSeconds', () => {
  it('is three minutes by default', () => {
    expect(matchSeconds('')).toBe(180);
  });

  it('takes a length from the address', () => {
    expect(matchSeconds('?roundSeconds=20')).toBe(20);
  });

  it('keeps the length within 5 to 600 seconds', () => {
    expect(matchSeconds('?roundSeconds=4')).toBe(5);
    expect(matchSeconds('?roundSeconds=601')).toBe(600);
  });

  it.each(['abc', '', '-5'])('ignores the unusable value "%s"', (value) => {
    expect(matchSeconds(`?roundSeconds=${value}`)).toBe(180);
  });
});
