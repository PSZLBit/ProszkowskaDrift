import { AXIS_MAX, AXIS_MIN } from './constants';
import { isJsonObject, type JsonObject } from './json';
import { fail, ok, type Result } from './result';

/** The axis and button keys a game's controller may send. */
export type InputSchema = { axes: string[]; buttons: string[] };

/** One input sample: axis values in [-1, 1] and button states. */
export type InputValues = { axes: Record<string, number>; buttons: Record<string, boolean> };

/**
 * Checks the shape and value ranges of `{axes, buttons}`. Out-of-range values
 * are rejected, not clamped (protocol-v2.md, Validation). Missing maps are empty.
 */
export function parseInputValues(data: JsonObject): Result<InputValues> {
  const rawAxes = data['axes'] === undefined ? {} : data['axes'];
  if (!isJsonObject(rawAxes)) {
    return fail('invalid_input', 'input axes is not an object');
  }
  const rawButtons = data['buttons'] === undefined ? {} : data['buttons'];
  if (!isJsonObject(rawButtons)) {
    return fail('invalid_input', 'input buttons is not an object');
  }

  const axes: Record<string, number> = {};
  for (const [key, value] of Object.entries(rawAxes)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < AXIS_MIN || value > AXIS_MAX) {
      return fail('invalid_input', `input axis ${key} is not a number in [${AXIS_MIN}, ${AXIS_MAX}]`);
    }
    axes[key] = value;
  }

  const buttons: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(rawButtons)) {
    if (typeof value !== 'boolean') {
      return fail('invalid_input', `input button ${key} is not a boolean`);
    }
    buttons[key] = value;
  }
  return ok({ axes, buttons });
}

/** Rejects axis or button keys that the game's controller schema does not declare. */
export function validateInput(values: InputValues, schema: InputSchema): Result<InputValues> {
  for (const key of Object.keys(values.axes)) {
    if (!schema.axes.includes(key)) {
      return fail('invalid_input', `input axis ${key} is not declared by the controller`);
    }
  }
  for (const key of Object.keys(values.buttons)) {
    if (!schema.buttons.includes(key)) {
      return fail('invalid_input', `input button ${key} is not declared by the controller`);
    }
  }
  return ok(values);
}
