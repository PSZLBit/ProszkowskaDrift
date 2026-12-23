import { GAME_ID_PATTERN, GAME_VERSION_PATTERN, MAX_CONTROLS, MAX_SLOTS } from './constants';
import type { InputSchema } from './input';
import { isJsonObject } from './json';
import { fail, ok, type Failure, type Result } from './result';

/** Game manifest `games/<id>/manifest.json` (D-51, protocol.md, Manifest). */
export type GameManifest = {
  id: string;
  version: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  controller: ControllerDefinition;
  /** The game's screen module for the host page (D-61); the host's test screen when absent. */
  screen?: string;
};

export const CONTROL_TYPES = ['button', 'axis-x', 'joystick', 'dpad', 'slider'] as const;
export type ControlType = (typeof CONTROL_TYPES)[number];

export const CONTROL_ZONES = ['left', 'center', 'right'] as const;
export type ControlZone = (typeof CONTROL_ZONES)[number];

export const ORIENTATIONS = ['landscape', 'portrait'] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

export type Control = { id: string; type: ControlType; zone: ControlZone };

export type ControllerDefinition =
  /** Controls of a zone in `stacked` go top to bottom instead of side by side (D-74). */
  | { kind: 'layout'; layout: { orientation: Orientation; controls: Control[]; stacked?: ControlZone[] } }
  /** Without an `orientation` a custom pad works in both (D-69). */
  | { kind: 'custom'; entry: string; orientation?: Orientation; inputSchema: InputSchema };

const MAX_NAME_LENGTH = 64;
/** Control ids have no dot: composite controls derive `<id>.x` style keys. */
const CONTROL_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
/** Input keys: a control id with an optional `.suffix`. */
const INPUT_KEY_PATTERN = /^[a-z][a-z0-9-]{0,31}(\.[a-z][a-z0-9-]{0,15})?$/;
/** A relative module path inside the game folder. */
const ENTRY_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_./-]*\.(ts|js)$/;

/** A relative `.ts` or `.js` path inside the game folder, with no `..` segment. */
function isModuleEntry(value: unknown): value is string {
  return typeof value === 'string' && ENTRY_PATTERN.test(value) && !value.split('/').includes('..');
}

function invalid(message: string): Failure {
  return fail('invalid_input', message);
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

/** Validates a parsed manifest. Unknown fields are dropped. */
export function parseManifest(value: unknown): Result<GameManifest> {
  if (!isJsonObject(value)) {
    return invalid('manifest is not an object');
  }
  const { id, version, name, minPlayers, maxPlayers } = value;
  if (typeof id !== 'string' || !GAME_ID_PATTERN.test(id)) {
    return invalid('manifest id must be lowercase kebab-case, 2 to 48 characters');
  }
  if (typeof version !== 'string' || !GAME_VERSION_PATTERN.test(version)) {
    return invalid('manifest version must be MAJOR.MINOR.PATCH');
  }
  if (typeof name !== 'string' || name.length === 0 || name.length > MAX_NAME_LENGTH) {
    return invalid(`manifest name must be 1 to ${MAX_NAME_LENGTH} characters`);
  }
  if (!isPlayerCount(minPlayers) || !isPlayerCount(maxPlayers) || minPlayers > maxPlayers) {
    return invalid(`manifest minPlayers and maxPlayers must be integers with 1 <= minPlayers <= maxPlayers <= ${MAX_SLOTS}`);
  }
  const controller = parseControllerDefinition(value['controller']);
  if (!controller.ok) {
    return controller;
  }
  const screen = value['screen'];
  if (screen !== undefined && !isModuleEntry(screen)) {
    return invalid('manifest screen must be a relative .ts or .js path inside the game folder');
  }
  return ok({
    id,
    version,
    name,
    minPlayers,
    maxPlayers,
    controller: controller.value,
    ...(screen === undefined ? {} : { screen }),
  });
}

function isPlayerCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_SLOTS;
}

/** Validates a controller definition (also used for `welcome` and `game_changed`). */
export function parseControllerDefinition(value: unknown): Result<ControllerDefinition> {
  if (!isJsonObject(value)) {
    return invalid('controller is not an object');
  }
  if (value['kind'] === 'layout') {
    return parseLayout(value['layout']);
  }
  if (value['kind'] === 'custom') {
    return parseCustom(value['entry'], value['orientation'], value['inputSchema']);
  }
  return invalid('controller.kind must be "layout" or "custom"');
}

function parseLayout(layout: unknown): Result<ControllerDefinition> {
  if (!isJsonObject(layout)) {
    return invalid('controller.layout is not an object');
  }
  const orientation = layout['orientation'];
  if (!isOneOf(ORIENTATIONS, orientation)) {
    return invalid(`controller.layout.orientation must be one of ${ORIENTATIONS.join(', ')}`);
  }
  const rawControls = layout['controls'];
  if (!Array.isArray(rawControls) || rawControls.length === 0 || rawControls.length > MAX_CONTROLS) {
    return invalid(`controller.layout.controls must have 1 to ${MAX_CONTROLS} entries`);
  }
  const controls: Control[] = [];
  const ids = new Set<string>();
  for (const control of rawControls) {
    if (!isJsonObject(control)) {
      return invalid('a layout control is not an object');
    }
    const { id, type, zone } = control;
    if (typeof id !== 'string' || !CONTROL_ID_PATTERN.test(id)) {
      return invalid('control id must be lowercase, start with a letter, and have no dot');
    }
    if (ids.has(id)) {
      return invalid(`duplicate control id ${id}`);
    }
    ids.add(id);
    if (!isOneOf(CONTROL_TYPES, type)) {
      return invalid(`control ${id} type must be one of ${CONTROL_TYPES.join(', ')}`);
    }
    if (!isOneOf(CONTROL_ZONES, zone)) {
      return invalid(`control ${id} zone must be one of ${CONTROL_ZONES.join(', ')}`);
    }
    controls.push({ id, type, zone });
  }
  const stacked = layout['stacked'];
  if (stacked === undefined) {
    return ok({ kind: 'layout', layout: { orientation, controls } });
  }
  if (!isZoneList(stacked)) {
    return invalid(`controller.layout.stacked must list different zones of ${CONTROL_ZONES.join(', ')}`);
  }
  return ok({ kind: 'layout', layout: { orientation, controls, stacked: [...stacked] } });
}

function isZoneList(value: unknown): value is ControlZone[] {
  return Array.isArray(value) && value.every((zone) => isOneOf(CONTROL_ZONES, zone)) && new Set(value).size === value.length;
}

function parseCustom(entry: unknown, orientation: unknown, rawSchema: unknown): Result<ControllerDefinition> {
  if (!isModuleEntry(entry)) {
    return invalid('controller.entry must be a relative .ts or .js path inside the game folder');
  }
  if (orientation !== undefined && !isOneOf(ORIENTATIONS, orientation)) {
    return invalid(`controller.orientation must be one of ${ORIENTATIONS.join(', ')}`);
  }
  if (!isJsonObject(rawSchema)) {
    return invalid('controller.inputSchema is not an object');
  }
  const axes = parseKeyList(rawSchema['axes'], 'axes');
  if (!axes.ok) {
    return axes;
  }
  const buttons = parseKeyList(rawSchema['buttons'], 'buttons');
  if (!buttons.ok) {
    return buttons;
  }
  const keys = [...axes.value, ...buttons.value];
  if (keys.length === 0 || keys.length > MAX_CONTROLS) {
    return invalid(`controller.inputSchema must declare 1 to ${MAX_CONTROLS} keys`);
  }
  const duplicate = keys.find((key, index) => keys.indexOf(key) !== index);
  if (duplicate !== undefined) {
    return invalid(`duplicate input key ${duplicate}`);
  }
  return ok({
    kind: 'custom',
    entry,
    ...(orientation === undefined ? {} : { orientation }),
    inputSchema: { axes: axes.value, buttons: buttons.value },
  });
}

function parseKeyList(value: unknown, field: 'axes' | 'buttons'): Result<string[]> {
  if (!Array.isArray(value)) {
    return invalid(`controller.inputSchema.${field} is not an array`);
  }
  const keys: string[] = [];
  for (const key of value) {
    if (typeof key !== 'string' || !INPUT_KEY_PATTERN.test(key)) {
      return invalid(`controller.inputSchema.${field} has an invalid key`);
    }
    keys.push(key);
  }
  return ok(keys);
}

/** How the phone is held for a controller; undefined when the pad works in both orientations. */
export function orientationFor(controller: ControllerDefinition): Orientation | undefined {
  return controller.kind === 'layout' ? controller.layout.orientation : controller.orientation;
}

/**
 * The input keys a controller may send. Layout mapping (protocol.md):
 * `button` -> button `<id>`; `axis-x` and `slider` -> axis `<id>`;
 * `joystick` -> axes `<id>.x`, `<id>.y`; `dpad` -> buttons `<id>.up|down|left|right`.
 */
export function inputSchemaFor(controller: ControllerDefinition): InputSchema {
  if (controller.kind === 'custom') {
    return { axes: [...controller.inputSchema.axes], buttons: [...controller.inputSchema.buttons] };
  }
  const axes: string[] = [];
  const buttons: string[] = [];
  for (const { id, type } of controller.layout.controls) {
    switch (type) {
      case 'button':
        buttons.push(id);
        break;
      case 'axis-x':
      case 'slider':
        axes.push(id);
        break;
      case 'joystick':
        axes.push(`${id}.x`, `${id}.y`);
        break;
      case 'dpad':
        buttons.push(`${id}.up`, `${id}.down`, `${id}.left`, `${id}.right`);
        break;
    }
  }
  return { axes, buttons };
}
