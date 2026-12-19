import { describe, expect, it } from 'vitest';
import { parseInputValues, validateInput, type InputSchema } from '../src/index';

const schema: InputSchema = { axes: ['steer', 'stick.x'], buttons: ['fire', 'pad.up'] };

describe('parseInputValues', () => {
  it('accepts axes and buttons with valid values', () => {
    const result = parseInputValues({ axes: { steer: -1, 'stick.x': 0.25 }, buttons: { fire: true, 'pad.up': false } });
    expect(result).toEqual({
      ok: true,
      value: { axes: { steer: -1, 'stick.x': 0.25 }, buttons: { fire: true, 'pad.up': false } },
    });
  });

  it('treats missing axes or buttons as empty', () => {
    expect(parseInputValues({})).toEqual({ ok: true, value: { axes: {}, buttons: {} } });
  });

  it.each([
    [{ axes: [] }, /axes/],
    [{ axes: null }, /axes/],
    [{ buttons: 'fire' }, /buttons/],
    [{ axes: { steer: 1.01 } }, /steer/],
    [{ axes: { steer: -1.5 } }, /steer/],
    [{ axes: { steer: '0.5' } }, /steer/],
    [{ axes: { steer: true } }, /steer/],
    [{ axes: { steer: null } }, /steer/],
    [{ buttons: { fire: 1 } }, /fire/],
    [{ buttons: { fire: 'true' } }, /fire/],
  ])('rejects %j', (data, pattern) => {
    const result = parseInputValues(data);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('invalid_input');
      expect(result.message).toMatch(pattern);
    }
  });
});

describe('validateInput', () => {
  it('accepts declared keys and a subset of them', () => {
    const values = { axes: { steer: 0.5 }, buttons: { fire: true } };
    expect(validateInput(values, schema)).toEqual({ ok: true, value: values });
  });

  it.each([
    [{ axes: { throttle: 0 }, buttons: {} }, /throttle/],
    [{ axes: {}, buttons: { jump: true } }, /jump/],
    [{ axes: { fire: 0 }, buttons: {} }, /fire/],
    [{ axes: {}, buttons: { steer: true } }, /steer/],
  ])('rejects undeclared or misplaced keys in %j', (values, pattern) => {
    const result = validateInput(values, schema);
    expect(result).toMatchObject({ ok: false, code: 'invalid_input' });
    if (!result.ok) {
      expect(result.message).toMatch(pattern);
    }
  });
});
