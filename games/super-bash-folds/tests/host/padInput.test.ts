import { describe, expect, it } from 'vitest';
import { PadInput } from '../../src/host/padInput';

const NONE = { attack: false, special: false, jump: false, shield: false, grab: false };
const pad = (x: number, y: number, buttons: Partial<typeof NONE> = {}) => ({
  axes: { 'stick.x': x, 'stick.y': y },
  buttons: { ...NONE, ...buttons },
});

describe('PadInput', () => {
  it('reports a press once and keeps the button held', () => {
    const input = new PadInput();
    input.update(pad(0, 0, { attack: true }));
    const first = input.take();
    expect([...first.pressed]).toEqual(['attack']);
    expect([...first.held]).toEqual(['attack']);
    const second = input.take();
    expect(second.pressed.size).toBe(0);
    expect([...second.held]).toEqual(['attack']);
  });

  it('keeps a tap that starts and ends between two simulation steps', () => {
    const input = new PadInput();
    input.update(pad(0, 0, { jump: true }));
    input.update(pad(0, 0));
    const frame = input.take();
    expect(frame.pressed.has('jump')).toBe(true);
    expect(frame.released.has('jump')).toBe(true);
    expect(frame.held.has('jump')).toBe(false);
  });

  it('does not repeat a press for keepalive messages', () => {
    const input = new PadInput();
    input.update(pad(1, 0));
    input.take();
    input.update(pad(1, 0));
    expect(input.take().pressed.size).toBe(0);
  });

  it('turns the stick into directions with hysteresis, up positive', () => {
    const input = new PadInput();
    input.update(pad(0.45, 0));
    expect(input.take().held.size).toBe(0);
    input.update(pad(0.6, 0.6));
    const diagonal = input.take();
    expect([...diagonal.held].sort()).toEqual(['right', 'up']);
    expect(diagonal.direction).toEqual({ x: 0.6, y: 0.6 });
    expect(diagonal.analog).toBe(true);
    input.update(pad(0.4, 0));
    expect([...input.take().held]).toEqual(['right']);
    input.update(pad(0.3, 0));
    expect(input.take().held.size).toBe(0);
  });

  it('lets go of everything when cleared', () => {
    const input = new PadInput();
    input.update(pad(-1, 0, { shield: true }));
    input.clear();
    const frame = input.take();
    expect(frame.held.size + frame.pressed.size + frame.released.size).toBe(0);
    expect(frame.direction).toEqual({ x: 0, y: 0 });
  });
});
