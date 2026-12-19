import { describe, expect, it } from 'vitest';
import { axisValue, dpadButtons, joystickValue, round2, sliderValue } from '../src/controls/geometry';

describe('round2', () => {
  it('rounds to two decimals without a negative zero', () => {
    expect(round2(0.12345)).toBe(0.12);
    expect(Object.is(round2(-0.001), 0)).toBe(true);
  });
});

describe('axisValue', () => {
  it('maps the horizontal offset from the center to -1..1', () => {
    expect(axisValue(50, 100)).toBe(0.5);
    expect(axisValue(-100, 100)).toBe(-1);
    expect(axisValue(250, 100)).toBe(1);
    expect(axisValue(-250, 100)).toBe(-1);
  });
});

describe('sliderValue', () => {
  it('maps the position along the track to 0..1', () => {
    expect(sliderValue(0, 200)).toBe(0);
    expect(sliderValue(50, 200)).toBe(0.25);
    expect(sliderValue(500, 200)).toBe(1);
    expect(sliderValue(-5, 200)).toBe(0);
  });
});

describe('joystickValue', () => {
  it('uses screen offsets with y up positive', () => {
    expect(joystickValue(50, 0, 100)).toEqual({ x: 0.5, y: 0 });
    expect(joystickValue(0, -100, 100)).toEqual({ x: 0, y: 1 });
    expect(joystickValue(0, 100, 100)).toEqual({ x: 0, y: -1 });
  });

  it('clamps to the unit circle', () => {
    const { x, y } = joystickValue(300, -300, 100);
    expect(Math.hypot(x, y)).toBeLessThanOrEqual(1.005);
    expect(x).toBe(0.71);
    expect(y).toBe(0.71);
  });

  it('ignores movement inside the 0.15 dead zone', () => {
    expect(joystickValue(10, 10, 100)).toEqual({ x: 0, y: 0 });
    expect(joystickValue(16, 0, 100)).toEqual({ x: 0.16, y: 0 });
  });
});

describe('dpadButtons', () => {
  const none = { up: false, down: false, left: false, right: false };

  it('presses one direction per side and two on a diagonal', () => {
    expect(dpadButtons(0, -80, 100)).toEqual({ ...none, up: true });
    expect(dpadButtons(80, 0, 100)).toEqual({ ...none, right: true });
    expect(dpadButtons(0, 80, 100)).toEqual({ ...none, down: true });
    expect(dpadButtons(-80, 0, 100)).toEqual({ ...none, left: true });
    expect(dpadButtons(60, -60, 100)).toEqual({ ...none, up: true, right: true });
    expect(dpadButtons(-60, 60, 100)).toEqual({ ...none, down: true, left: true });
  });

  it('presses nothing near the center', () => {
    expect(dpadButtons(10, -10, 100)).toEqual(none);
  });
});
