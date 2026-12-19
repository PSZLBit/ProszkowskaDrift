import { inputSchemaFor, parseManifest, validateInput, type ControllerDefinition } from '@pd/protocol';
import { describe, expect, it } from 'vitest';
import drift from '../../../games/proszkowska-drift/manifest.json';
import { neutralStates, toInputValues } from '../src/inputState';

const ALL: Extract<ControllerDefinition, { kind: 'layout' }> = {
  kind: 'layout',
  layout: {
    orientation: 'landscape',
    controls: [
      { id: 'fire', type: 'button', zone: 'right' },
      { id: 'steer', type: 'axis-x', zone: 'left' },
      { id: 'stick', type: 'joystick', zone: 'left' },
      { id: 'pad', type: 'dpad', zone: 'center' },
      { id: 'throttle', type: 'slider', zone: 'right' },
    ],
  },
};

describe('input state', () => {
  it('starts neutral with every key of the derived schema', () => {
    const values = toInputValues(ALL.layout, neutralStates(ALL.layout));
    const schema = inputSchemaFor(ALL);
    expect(Object.keys(values.axes).sort()).toEqual([...schema.axes].sort());
    expect(Object.keys(values.buttons).sort()).toEqual([...schema.buttons].sort());
    expect(values).toEqual({
      axes: { steer: 0, 'stick.x': 0, 'stick.y': 0, throttle: 0 },
      buttons: { fire: false, 'pad.up': false, 'pad.down': false, 'pad.left': false, 'pad.right': false },
    });
  });

  it('maps control states to input values the room accepts', () => {
    const states = neutralStates(ALL.layout);
    states['fire'] = { kind: 'button', pressed: true };
    states['steer'] = { kind: 'axis', value: -0.5 };
    states['stick'] = { kind: 'joystick', x: 0.3, y: -1 };
    states['pad'] = { kind: 'dpad', up: true, down: false, left: false, right: true };
    states['throttle'] = { kind: 'axis', value: 0.75 };
    const values = toInputValues(ALL.layout, states);
    expect(values).toEqual({
      axes: { steer: -0.5, 'stick.x': 0.3, 'stick.y': -1, throttle: 0.75 },
      buttons: { fire: true, 'pad.up': true, 'pad.down': false, 'pad.left': false, 'pad.right': true },
    });
    expect(validateInput(values, inputSchemaFor(ALL)).ok).toBe(true);
  });

  it('covers the Proszkowska Drift manifest as given (D-14 stays TBD)', () => {
    const manifest = parseManifest(drift);
    if (!manifest.ok || manifest.value.controller.kind !== 'layout') {
      throw new Error('expected a layout manifest');
    }
    const { controller } = manifest.value;
    const values = toInputValues(controller.layout, neutralStates(controller.layout));
    expect(validateInput(values, inputSchemaFor(controller)).ok).toBe(true);
    expect(Object.keys(values.buttons)).toEqual(controller.layout.controls.map((control) => control.id));
  });
});
