import type { CarInput } from '../sim/car';

/**
 * Maps the interim D-14 layout (buttons `left`, `right`, `forward`, `reverse`;
 * not final) to car input. Opposite buttons cancel; missing keys are released.
 */
export function carInputFromButtons(buttons: Readonly<Record<string, boolean>>): CarInput {
  const held = (key: string) => (buttons[key] === true ? 1 : 0);
  return {
    steer: held('right') - held('left'),
    throttle: held('forward') - held('reverse'),
  };
}
