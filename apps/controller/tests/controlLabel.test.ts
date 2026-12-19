import { describe, expect, it } from 'vitest';
import { controlLabel } from '../src/controls/Controls';

describe('controlLabel', () => {
  it('writes a control id in sentence case', () => {
    expect(controlLabel('forward')).toBe('Forward');
    expect(controlLabel('left')).toBe('Left');
    expect(controlLabel('a')).toBe('A');
  });
});
