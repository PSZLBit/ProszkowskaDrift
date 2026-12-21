import { describe, expect, it, vi } from 'vitest';
import { InputScheduler } from '@pd/sdk';
import { HeldButton, MIN_PRESS_MS, MIN_RELEASE_MS, stickValue } from '../src/pad/padState';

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

  it('reports a second tap that starts while the first is still stretched', () => {
    const { changes, button } = setup();
    button.press(1);
    button.release(1);
    button.press(2);
    button.release(2);
    expect(changes).toEqual([true]);
    vi.advanceTimersByTime(MIN_PRESS_MS);
    expect(changes).toEqual([true, false]);
    vi.advanceTimersByTime(MIN_RELEASE_MS);
    expect(changes).toEqual([true, false, true]);
    vi.advanceTimersByTime(MIN_PRESS_MS);
    expect(changes).toEqual([true, false, true, false]);
  });

  it('joins further taps instead of queueing them, and ends held under a resting finger', () => {
    const { changes, button } = setup();
    for (let tap = 0; tap < 5; tap++) {
      button.press(1);
      button.release(1);
    }
    button.press(1);
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([true, false, true]);
    button.release(1);
    expect(changes).toEqual([true, false, true, false]);
  });

  it.each([10, 20, 30, 60])('gets two taps %i ms apart through the send interval while the stick moves', (gap) => {
    for (let offset = 0; offset < 34; offset++) {
      vi.useFakeTimers({ now: 1000 });
      const sent: boolean[] = [];
      let x = 0;
      let attack = false;
      const scheduler = new InputScheduler({
        send: ({ buttons }) => sent.push(buttons['attack']!),
        neutral: { axes: { x }, buttons: { attack } },
      });
      const update = () => scheduler.update({ axes: { x }, buttons: { attack } });
      const button = new HeldButton((held) => {
        attack = held;
        update();
      });
      scheduler.setPlaying(true);
      const stick = setInterval(() => {
        x = (x + 0.01) % 1;
        update();
      }, 8);
      vi.advanceTimersByTime(40 + offset);
      for (const wait of [gap, 200]) {
        button.press(1);
        vi.advanceTimersByTime(70);
        button.release(1);
        vi.advanceTimersByTime(wait);
      }
      clearInterval(stick);
      scheduler.dispose();
      expect(sent.filter((held, index) => held && !sent[index - 1])).toHaveLength(2);
    }
  });

  it('lets go of everything on clear', () => {
    const { changes, button } = setup();
    button.press(1);
    button.clear();
    vi.advanceTimersByTime(100);
    expect(changes).toEqual([true, false]);
  });
});
