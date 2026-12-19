import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputScheduler } from '../src/inputScheduler';

const NEUTRAL = { axes: { steer: 0 }, buttons: { go: false } };
const v = (steer: number, go = false) => ({ axes: { steer }, buttons: { go } });

function setup() {
  const sent: Array<{ at: number; values: unknown }> = [];
  const scheduler = new InputScheduler({ send: (values) => sent.push({ at: Date.now(), values }), neutral: NEUTRAL });
  return { scheduler, sent };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('InputScheduler', () => {
  it('sends nothing outside playing', () => {
    const { scheduler, sent } = setup();
    scheduler.update(v(0.5));
    vi.advanceTimersByTime(2000);
    expect(sent).toEqual([]);
  });

  it('sends the current state once when playing starts', () => {
    const { scheduler, sent } = setup();
    scheduler.update(v(0.5));
    scheduler.setPlaying(true);
    expect(sent).toEqual([{ at: 0, values: v(0.5) }]);
  });

  it('sends a change at once and caps changes at 30 Hz with one trailing send', () => {
    const { scheduler, sent } = setup();
    scheduler.setPlaying(true);
    vi.advanceTimersByTime(100);
    scheduler.update(v(0.1));
    vi.advanceTimersByTime(10);
    scheduler.update(v(0.2));
    vi.advanceTimersByTime(5);
    scheduler.update(v(0.3));
    vi.advanceTimersByTime(40);
    expect(sent.map((entry) => entry.at)).toEqual([0, 100, 134]);
    expect(sent.at(-1)?.values).toEqual(v(0.3));
  });

  it('ignores an update that does not change the values', () => {
    const { scheduler, sent } = setup();
    scheduler.setPlaying(true);
    vi.advanceTimersByTime(100);
    scheduler.update(NEUTRAL);
    expect(sent).toHaveLength(1);
  });

  it('repeats the current state at 4 Hz while playing', () => {
    const { scheduler, sent } = setup();
    scheduler.update(v(1, true));
    scheduler.setPlaying(true);
    vi.advanceTimersByTime(1000);
    expect(sent.map((entry) => entry.at)).toEqual([0, 250, 500, 750, 1000]);
    expect(sent.every((entry) => JSON.stringify(entry.values) === JSON.stringify(v(1, true)))).toBe(true);
  });

  it('restarts the keepalive after each change', () => {
    const { scheduler, sent } = setup();
    scheduler.setPlaying(true);
    vi.advanceTimersByTime(200);
    scheduler.update(v(0.4));
    vi.advanceTimersByTime(250);
    expect(sent.map((entry) => entry.at)).toEqual([0, 200, 450]);
  });

  it('stops outside playing and resumes with the held state', () => {
    const { scheduler, sent } = setup();
    scheduler.update(v(1, true));
    scheduler.setPlaying(true);
    scheduler.setPlaying(false);
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(1);
    scheduler.setPlaying(true);
    expect(sent.at(-1)?.values).toEqual(v(1, true));
  });

  it('returns to a new neutral state when the pad resets', () => {
    const { scheduler, sent } = setup();
    scheduler.setPlaying(true);

    scheduler.update(v(0.7));
    scheduler.reset({ axes: { x: 0 }, buttons: {} });
    vi.advanceTimersByTime(300);
    expect(sent.at(-1)?.values).toEqual({ axes: { x: 0 }, buttons: {} });
  });
});
