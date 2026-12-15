import { describe, expect, it } from 'vitest';
import { SlotInputStore, INPUT_TIMEOUT_MS } from '../src/input/slotInputStore';

describe('SlotInputStore', () => {
  it('uses a 500 ms per-slot timeout', () => {
    expect(INPUT_TIMEOUT_MS).toBe(500);
  });

  it('keeps each slot independent and returns neutral for unseen slots', () => {
    const store = new SlotInputStore();
    expect(store.setInput(1, 0.5, 1.0, 1, 1000)).toBe(true);
    expect(store.setInput(2, -0.5, -1.0, 1, 1000)).toBe(true);
    expect(store.getInput(1, 1000)).toEqual({ steer: 0.5, throttle: 1.0 });
    expect(store.getInput(2, 1000)).toEqual({ steer: -0.5, throttle: -1.0 });
    expect(store.getInput(3, 1000)).toEqual({ steer: 0, throttle: 0 });
  });

  it('ignores duplicate and older sequences, accepts newer ones', () => {
    const store = new SlotInputStore();
    store.setInput(1, 0.5, 1.0, 1, 1000);
    expect(store.setInput(1, 0, 0, 1, 1001)).toBe(false);
    expect(store.setInput(1, 0, 0, 0, 1001)).toBe(false);
    expect(store.setInput(1, 0, 0, 2, 1001)).toBe(true);
    expect(store.getLastSeq(1)).toBe(2);
  });

  it('expires input at exactly the timeout boundary', () => {
    const store = new SlotInputStore();
    store.setInput(1, 0.5, 1.0, 2, 1000);
    expect(store.hasRecentInput(1, 1499)).toBe(true);
    expect(store.hasRecentInput(1, 1500)).toBe(false);
    expect(store.getInput(1, 1500)).toEqual({ steer: 0, throttle: 0 });
  });

  it('keeps a deliberately neutral sample as recent input', () => {
    const store = new SlotInputStore();
    store.setInput(1, 0, 0, 1, 1000);
    expect(store.hasRecentInput(1, 1200)).toBe(true);
    expect(store.getInput(1, 1200)).toEqual({ steer: 0, throttle: 0 });
  });

  it('clears one slot without touching the others', () => {
    const store = new SlotInputStore();
    store.setInput(1, 0.5, 1.0, 1, 1000);
    store.setInput(2, 0.25, 0.25, 1, 1000);
    store.clearSlot(2);
    expect(store.getInput(2, 1000)).toEqual({ steer: 0, throttle: 0 });
    expect(store.getInput(1, 1001)).toEqual({ steer: 0.5, throttle: 1.0 });
    expect(store.setInput(2, 0.25, 0.25, 0, 1002)).toBe(true);
    expect(store.activeSlots(1002)).toEqual([1, 2]);
  });

  it('clearAll resets every slot and rejects invalid slot numbers', () => {
    const store = new SlotInputStore();
    store.setInput(1, 0.5, 1.0, 1, 1000);
    store.setInput(2, 0.5, 1.0, 1, 1000);
    store.clearAll();
    expect(store.getInput(1, 1000)).toEqual({ steer: 0, throttle: 0 });
    expect(store.getInput(2, 1000)).toEqual({ steer: 0, throttle: 0 });
    expect(store.setInput(0, 0, 0, 1, 0)).toBe(false);
    expect(store.setInput(5, 0, 0, 1, 0)).toBe(false);
  });

  it('clamps steer and throttle to [-1, 1]', () => {
    const store = new SlotInputStore();
    store.setInput(1, 3, -7, 1, 1000);
    expect(store.getInput(1, 1000)).toEqual({ steer: 1, throttle: -1 });
  });
});
