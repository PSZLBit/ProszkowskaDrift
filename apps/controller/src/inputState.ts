import type { Control, ControlZone, InputValues } from '@pd/protocol';
import type { DpadButtons } from './controls/geometry';

/** Live state of one control; sliders and axes share `axis`. */
export type ControlState =
  | { kind: 'button'; pressed: boolean }
  | { kind: 'axis'; value: number }
  | { kind: 'joystick'; x: number; y: number }
  | ({ kind: 'dpad' } & DpadButtons);

export type LayoutDefinition = { controls: Control[]; stacked?: ControlZone[] };

export function neutralState(control: Control): ControlState {
  switch (control.type) {
    case 'button':
      return { kind: 'button', pressed: false };
    case 'axis-x':
    case 'slider':
      return { kind: 'axis', value: 0 };
    case 'joystick':
      return { kind: 'joystick', x: 0, y: 0 };
    case 'dpad':
      return { kind: 'dpad', up: false, down: false, left: false, right: false };
  }
}

export function neutralStates(layout: LayoutDefinition): Record<string, ControlState> {
  return Object.fromEntries(layout.controls.map((control) => [control.id, neutralState(control)]));
}

/**
 * The complete input for a layout, with the keys of the derived schema
 * (`inputSchemaFor`): every control is always present, so the room never sees
 * partial state.
 */
export function toInputValues(layout: LayoutDefinition, states: Record<string, ControlState>): InputValues {
  const values: InputValues = { axes: {}, buttons: {} };
  for (const control of layout.controls) {
    const state = states[control.id] ?? neutralState(control);
    if (state.kind === 'button') {
      values.buttons[control.id] = state.pressed;
    } else if (state.kind === 'axis') {
      values.axes[control.id] = state.value;
    } else if (state.kind === 'joystick') {
      values.axes[`${control.id}.x`] = state.x;
      values.axes[`${control.id}.y`] = state.y;
    } else {
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        values.buttons[`${control.id}.${direction}`] = state[direction];
      }
    }
  }
  return values;
}
