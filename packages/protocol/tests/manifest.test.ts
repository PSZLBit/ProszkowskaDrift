import { describe, expect, it } from 'vitest';
import { MAX_CONTROLS, MAX_SLOTS, inputSchemaFor, orientationFor, parseManifest, type ControllerDefinition } from '../src/index';
import example from './fixtures/proszkowska-drift.manifest.json';

type Mutable = Record<string, unknown>;

function manifest(changes: Mutable = {}): Mutable {
  return { ...(JSON.parse(JSON.stringify(example)) as Mutable), ...changes };
}

function layout(controls: unknown[], orientation: unknown = 'landscape'): Mutable {
  return { kind: 'layout', layout: { orientation, controls } };
}

function custom(changes: Mutable = {}): Mutable {
  return { kind: 'custom', entry: 'controller.ts', inputSchema: { axes: ['x'], buttons: ['fire'] }, ...changes };
}

function expectInvalid(value: unknown, pattern: RegExp): void {
  const result = parseManifest(value);
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.code).toBe('invalid_input');
    expect(result.message).toMatch(pattern);
  }
}

describe('parseManifest', () => {
  it('accepts the Proszkowska Drift example from the hosted platform plan', () => {
    const result = parseManifest(example);
    expect(result).toEqual({ ok: true, value: example });
  });

  it('accepts a custom controller and drops unknown fields', () => {
    const result = parseManifest(manifest({ controller: custom({ extra: 1 }), extra: true }));
    expect(result.ok && result.value.controller).toEqual({
      kind: 'custom',
      entry: 'controller.ts',
      inputSchema: { axes: ['x'], buttons: ['fire'] },
    });
    expect(result.ok && 'extra' in result.value).toBe(false);
  });

  it('accepts every built-in control type, zone, and orientation', () => {
    const controls = [
      { id: 'a', type: 'button', zone: 'left' },
      { id: 'b', type: 'axis-x', zone: 'center' },
      { id: 'c', type: 'joystick', zone: 'right' },
      { id: 'd', type: 'dpad', zone: 'left' },
      { id: 'e', type: 'slider', zone: 'right' },
    ];
    expect(parseManifest(manifest({ controller: layout(controls, 'portrait') })).ok).toBe(true);
  });

  it.each([null, [], 'x', 3])('rejects a manifest that is not an object: %j', (value) => {
    expectInvalid(value, /manifest/);
  });

  it.each(['', 'Proszkowska', '1game', 'game_id', 'a'.repeat(49), 7])('rejects game id %j', (id) => {
    expectInvalid(manifest({ id }), /id/);
  });

  it.each(['1.0', 'v1.0.0', '1.0.0-beta', '', 1])('rejects version %j', (version) => {
    expectInvalid(manifest({ version }), /version/);
  });

  it.each(['', 'x'.repeat(65), null])('rejects name %j', (name) => {
    expectInvalid(manifest({ name }), /name/);
  });

  it.each([
    [0, 4],
    [1, MAX_SLOTS + 1],
    [3, 2],
    [1.5, 4],
    ['1', 4],
  ])('rejects player counts min %j max %j', (minPlayers, maxPlayers) => {
    expectInvalid(manifest({ minPlayers, maxPlayers }), /Players/);
  });

  it('rejects a missing or unknown controller kind', () => {
    expectInvalid(manifest({ controller: undefined }), /controller/);
    expectInvalid(manifest({ controller: { kind: 'voice' } }), /controller.kind/);
  });

  it('rejects a bad orientation', () => {
    expectInvalid(manifest({ controller: layout([{ id: 'a', type: 'button', zone: 'left' }], 'square') }), /orientation/);
  });

  it('rejects an empty or too long control list', () => {
    expectInvalid(manifest({ controller: layout([]) }), /controls/);
    const many = Array.from({ length: MAX_CONTROLS + 1 }, (_, i) => ({ id: `b${i}`, type: 'button', zone: 'left' }));
    expectInvalid(manifest({ controller: layout(many) }), /controls/);
  });

  it.each([
    [{ id: 'a', type: 'wheel', zone: 'left' }, /type/],
    [{ id: 'a', type: 'button', zone: 'top' }, /zone/],
    [{ id: 'A', type: 'button', zone: 'left' }, /id/],
    [{ id: 'a.b', type: 'button', zone: 'left' }, /id/],
    [{ type: 'button', zone: 'left' }, /id/],
    ['button', /control/],
  ])('rejects control %j', (control, pattern) => {
    expectInvalid(manifest({ controller: layout([control]) }), pattern);
  });

  it('rejects duplicate control ids', () => {
    const controls = [
      { id: 'a', type: 'button', zone: 'left' },
      { id: 'a', type: 'slider', zone: 'right' },
    ];
    expectInvalid(manifest({ controller: layout(controls) }), /duplicate/);
  });

  it.each(['../controller.ts', '/controller.ts', 'a/../b.ts', 'controller.css', '', 'https://x.test/c.js'])(
    'rejects custom entry %j',
    (entry) => {
      expectInvalid(manifest({ controller: custom({ entry }) }), /entry/);
    },
  );

  it('accepts an optional screen module entry (D-61)', () => {
    expect(parseManifest(manifest({ screen: 'screen.ts' }))).toMatchObject({ ok: true, value: { screen: 'screen.ts' } });
    expect(parseManifest(manifest({ screen: 'src/screen/index.js' })).ok).toBe(true);
    const without = parseManifest(manifest());
    expect(without.ok && 'screen' in without.value).toBe(false);
  });

  it.each(['../screen.ts', '/screen.ts', 'a/../b.ts', '..\\screen.ts', 'src\\screen.ts', 'screen.css', '', 7])(
    'rejects screen entry %j',
    (screen) => {
      expectInvalid(manifest({ screen }), /screen/);
    },
  );

  it('accepts optional stacked zones in a layout (D-74)', () => {
    const controls = [{ id: 'a', type: 'button', zone: 'right' }];
    const withStacked = (stacked: unknown) => manifest({ controller: { kind: 'layout', layout: { orientation: 'landscape', controls, stacked } } });
    expect(parseManifest(withStacked(['left', 'right']))).toMatchObject({
      ok: true,
      value: { controller: { layout: { stacked: ['left', 'right'] } } },
    });
    const without = parseManifest(manifest({ controller: layout(controls) }));
    expect(without.ok && without.value.controller.kind === 'layout' && 'stacked' in without.value.controller.layout).toBe(false);
    for (const stacked of ['right', ['top'], ['right', 'right'], [1], null]) {
      expectInvalid(withStacked(stacked), /stacked/);
    }
  });

  it('accepts an optional custom controller orientation (D-69)', () => {
    for (const orientation of ['landscape', 'portrait']) {
      const parsed = parseManifest(manifest({ controller: custom({ orientation }) }));
      expect(parsed).toMatchObject({ ok: true, value: { controller: { orientation } } });
      expect(parsed.ok && orientationFor(parsed.value.controller)).toBe(orientation);
    }
    const without = parseManifest(manifest({ controller: custom({}) }));
    expect(without.ok && 'orientation' in without.value.controller).toBe(false);
    expect(without.ok && orientationFor(without.value.controller)).toBeUndefined();
    expectInvalid(manifest({ controller: custom({ orientation: 'square' }) }), /orientation/);
  });

  it('accepts a nested relative custom entry', () => {
    expect(parseManifest(manifest({ controller: custom({ entry: 'src/pad/controller.js' }) })).ok).toBe(true);
  });

  it.each([
    [undefined, /inputSchema/],
    [{ axes: ['x'] }, /buttons/],
    [{ axes: 'x', buttons: [] }, /axes/],
    [{ axes: ['X'], buttons: [] }, /key/],
    [{ axes: ['x'], buttons: ['x'] }, /duplicate/],
    [{ axes: [], buttons: [] }, /inputSchema/],
    [{ axes: Array.from({ length: MAX_CONTROLS + 1 }, (_, i) => `a${i}`), buttons: [] }, /inputSchema/],
  ])('rejects custom input schema %j', (inputSchema, pattern) => {
    expectInvalid(manifest({ controller: custom({ inputSchema }) }), pattern);
  });
});

describe('inputSchemaFor', () => {
  it('maps layout controls to axis and button keys', () => {
    const controller: ControllerDefinition = {
      kind: 'layout',
      layout: {
        orientation: 'landscape',
        controls: [
          { id: 'fire', type: 'button', zone: 'right' },
          { id: 'steer', type: 'axis-x', zone: 'left' },
          { id: 'stick', type: 'joystick', zone: 'left' },
          { id: 'pad', type: 'dpad', zone: 'right' },
          { id: 'power', type: 'slider', zone: 'center' },
        ],
      },
    };
    expect(inputSchemaFor(controller)).toEqual({
      axes: ['steer', 'stick.x', 'stick.y', 'power'],
      buttons: ['fire', 'pad.up', 'pad.down', 'pad.left', 'pad.right'],
    });
  });

  it('returns the declared schema of a custom controller', () => {
    const controller: ControllerDefinition = {
      kind: 'custom',
      entry: 'controller.ts',
      inputSchema: { axes: ['x'], buttons: ['fire'] },
    };
    expect(inputSchemaFor(controller)).toEqual({ axes: ['x'], buttons: ['fire'] });
  });
});
