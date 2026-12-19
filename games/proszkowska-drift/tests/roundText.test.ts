import { describe, expect, it } from 'vitest';
import { formatBoardRow, formatRemaining, formatResultLine } from '../src/ui/roundText';

describe('formatRemaining (MM:SS truncation)', () => {
  it('formats whole minutes and seconds', () => {
    expect(formatRemaining(180_000)).toBe('03:00');
    expect(formatRemaining(61_000)).toBe('01:01');
  });

  it('truncates partial seconds', () => {
    expect(formatRemaining(59_999)).toBe('00:59');
    expect(formatRemaining(1_000)).toBe('00:01');
  });

  it('clamps negative time to zero', () => {
    expect(formatRemaining(-5)).toBe('00:00');
  });
});

describe('formatBoardRow', () => {
  it('shows slot, score, status, and hits', () => {
    expect(formatBoardRow({ slot: 1, score: 120.9, status: 'Parked', hits: 1 })).toBe('P1   120   Parked       1 hit');
    expect(formatBoardRow({ slot: 2, score: 0, status: 'A-02', hits: 3 })).toBe('P2   0   A-02         3 hits');
  });

  it('pads the status to 10 characters, as hud.gd %-10s does, so the columns line up', () => {
    const short = formatBoardRow({ slot: 1, score: 0, status: 'A-02', hits: 0 });
    const long = formatBoardRow({ slot: 2, score: 0, status: 'Parked', hits: 0 });
    expect(short.indexOf('0 hits')).toBe(long.indexOf('0 hits'));
  });
});

describe('formatResultLine', () => {
  it('shows rank, slot, score, state, hits, and time', () => {
    expect(
      formatResultLine(1, { slot: 2, score: 103, parked: true, hits: 0, completionMs: 12_400 }),
    ).toBe('1. P2   103   Parked   0 hits   12.4 s');
  });

  it('shows no park and a dash when the task was not completed', () => {
    expect(
      formatResultLine(2, { slot: 3, score: 0, parked: false, hits: 1, completionMs: -1 }),
    ).toBe('2. P3   0   No park   1 hit   -');
  });
});
