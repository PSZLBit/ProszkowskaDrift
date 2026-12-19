import { describe, expect, it } from 'vitest';
import { carInputFromButtons } from '../../src/host/inputMapping';

describe('carInputFromButtons', () => {
  it('is neutral with nothing held', () => {
    expect(carInputFromButtons({})).toEqual({ steer: 0, throttle: 0 });
  });

  it('maps the interim layout buttons to steer and throttle', () => {
    expect(carInputFromButtons({ right: true, forward: true })).toEqual({ steer: 1, throttle: 1 });
    expect(carInputFromButtons({ left: true, reverse: true })).toEqual({ steer: -1, throttle: -1 });
  });

  it('cancels opposite buttons held together', () => {
    expect(carInputFromButtons({ left: true, right: true, forward: true, reverse: true })).toEqual({
      steer: 0,
      throttle: 0,
    });
  });

  it('treats released and unknown keys as not held', () => {
    expect(carInputFromButtons({ left: false, forward: true, boost: true })).toEqual({ steer: 0, throttle: 1 });
  });
});
