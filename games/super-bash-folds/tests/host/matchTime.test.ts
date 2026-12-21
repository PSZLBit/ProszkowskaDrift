import { describe, expect, it } from 'vitest';
import { matchSeconds } from '../../src/host/matchTime';

describe('matchSeconds', () => {
  it('is three minutes by default', () => {
    expect(matchSeconds('')).toBe(180);
  });

  it('takes a length from the address', () => {
    expect(matchSeconds('?roundSeconds=20')).toBe(20);
  });

  it.each(['abc', '', '4', '601'])('ignores the unusable value "%s"', (value) => {
    expect(matchSeconds(`?roundSeconds=${value}`)).toBe(180);
  });
});
