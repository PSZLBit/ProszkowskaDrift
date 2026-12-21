import { describe, expect, it, vi } from 'vitest';
import { HeldButton, MIN_PRESS_MS, stickValue } from '../src/pad/padState';

describe('stickValue', () => {
  it('is neutral inside the dead zone', () => {
    expect(stickValue(5, 5, 100)).toEqual({ x: 0, y: 0 });
  });

  it('points up for a finger above the start and stays inside the unit circle', () => {
    expect(stickValue(0, -50, 100)).toEqual({ x: 0, y: 0.5 });
    expect(stickValue(300, 0, 100)).toEqual({ x: 1, y: 0 });
    const diagonal = stickValue(200, 200, 100);
    expect(diagonal).toEqual({ x: 0.71, y: -0.71 });
  });
});

describe('HeldButton', () => {
  const setup = () => {
    vi.useFakeTimers({ now: 1000 });
    const changes: boolean[] = [];
    return { changes, button: new HeldButton((held) => changes.push(held)) };
  };

  it('stretches a very short tap so it is always sent', () => {
    const { changes, button } = setup();
    button.press(1);
    vi.advanceTimersByTime(10);
    button.release(1);
    expect(changes).toEqual([true]);
    vi.advanceTimersByTime(MIN_PRESS_MS);
    expect(changes).toEqual([true, false]);
  });

  it('lets go at once after a longer press', () => {
    const { changes, button } = setup();
    button.press(1);
    vi.advanceTimersByTime(MIN_PRESS_MS);
    button.release(1);
    expect(changes).toEqual([true, false]);
  });

  it('stays held while any finger is on it', () => {
    const { changes, button } = setup();
    button.press(1);
    button.press(2);
    vi.advanceTimersByTime(100);
    button.release(1);
    expect(changes).toEqual([true]);
    button.release(2);
    expect(changes).toEqual([true, false]);
  });

  it('sends a second tap that starts while the first is still stretched', () => {
    const { changes, button } = setup();
    button.press(1);
    button.release(1);
    button.press(2);
    expect(changes).toEqual([true, false, true]);
    vi.advanceTimersByTime(MIN_PRESS_MS);
    expect(changes).toEqual([true, false, true]);
  });

  it('lets go of everything on clear', () => {
    const { changes, button } = setup();
    button.press(1);
    button.clear();
    vi.advanceTimersByTime(100);
    expect(changes).toEqual([true, false]);
  });
});
