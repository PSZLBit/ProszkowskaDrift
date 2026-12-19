import { describe, expect, it } from 'vitest';
import { LAYOUT_FEEDBACK_LIMITS, layoutFeedback, parseLayoutFeedback } from '../src/index';

describe('parseLayoutFeedback', () => {
  it('reads a status line and a vibration pattern', () => {
    expect(parseLayoutFeedback({ status: 'Park in A3', vibrate: [60, 40, 60] })).toEqual({
      status: 'Park in A3',
      vibrate: [60, 40, 60],
    });
  });

  it('keeps an empty status, which clears the line', () => {
    expect(parseLayoutFeedback({ status: '' })).toEqual({ status: '' });
  });

  it('ignores unknown fields and returns nothing for an empty payload', () => {
    expect(parseLayoutFeedback({ other: 1 })).toEqual({});
  });

  it('drops a status that is not a string or too long', () => {
    expect(parseLayoutFeedback({ status: 3 })).toEqual({});
    expect(parseLayoutFeedback({ status: 'x'.repeat(LAYOUT_FEEDBACK_LIMITS.statusLength + 1) })).toEqual({});
    expect(parseLayoutFeedback({ status: 'x'.repeat(LAYOUT_FEEDBACK_LIMITS.statusLength) }).status).toHaveLength(
      LAYOUT_FEEDBACK_LIMITS.statusLength,
    );
  });

  it.each([
    ['not an array', 40],
    ['empty', []],
    ['too many entries', [1, 1, 1, 1, 1, 1, 1, 1, 1]],
    ['a negative entry', [10, -1]],
    ['an entry over the limit', [LAYOUT_FEEDBACK_LIMITS.vibrateMs + 1]],
    ['a fraction', [10.5]],
    ['a non-number', ['10']],
  ])('drops a vibration pattern that is %s', (_name, vibrate) => {
    expect(parseLayoutFeedback({ vibrate } as never)).toEqual({});
  });
});

describe('layoutFeedback', () => {
  it('builds a payload that parses back to itself', () => {
    const payload = layoutFeedback({ status: 'Parked! +950', vibrate: [60, 40, 60] });
    expect(parseLayoutFeedback(payload)).toEqual({ status: 'Parked! +950', vibrate: [60, 40, 60] });
  });

  it('leaves out fields that are not given', () => {
    expect(layoutFeedback({ vibrate: [40] })).toEqual({ vibrate: [40] });
  });
});
