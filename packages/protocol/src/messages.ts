import { GAME_ID_PATTERN, GAME_VERSION_PATTERN, MAX_CUSTOM_PAYLOAD_BYTES, TOKEN_PATTERN } from './constants';
import type { Envelope } from './envelope';
import { encodeFrame } from './envelope';
import { isErrorCode, isHostDeniedCode, type ErrorCode, type HostDeniedCode } from './errors';
import { Fields } from './fields';
import { parseInputValues, type InputValues } from './input';
import { isJsonObject, utf8ByteLength, type JsonObject } from './json';
import { parseControllerDefinition, type ControllerDefinition } from './manifest';
import { normalizePlayerName } from './playerName';
import { fail, ok, type Result } from './result';
import { isRoomCode } from './roomCode';

/** Message types and parsers for every direction of protocol version 2. */

export const PHASES = ['attract', 'ready', 'countdown', 'playing', 'paused', 'results', 'ended'] as const;
export type Phase = (typeof PHASES)[number];

export const HOST_COMMANDS = ['start', 'pause', 'resume', 'reset', 'end', 'kick'] as const;
export type HostCommand = (typeof HOST_COMMANDS)[number];

export type PhaseUpdate = { phase: Phase; timeLeftMs?: number; roundId: number };
/** `name`: the player's optional display name (D-65); the slot identifies the player. */
export type PlayerInfo = { slot: number; label: string; color: string; name?: string };
/** `reserved`: a player token holds the slot, connected or not (D-62). */
export type SlotInfo = PlayerInfo & { connected: boolean; reserved: boolean };
export type GameRef = { id: string; version: string; controller: ControllerDefinition };

export type HostToRoom =
  | { type: 'resume'; hostToken: string }
  | { type: 'select_game'; gameId: string }
  | { type: 'host_command'; command: HostCommand; slot?: number }
  | ({ type: 'phase' } & PhaseUpdate)
  | { type: 'to_player'; slot: number; payload: JsonObject }
  | { type: 'broadcast'; payload: JsonObject };

export type RoomToHost =
  | { type: 'room_state'; code: string; gameId: string; phase: Phase; roundId: number; slots: SlotInfo[] }
  | ({ type: 'player_joined' } & PlayerInfo)
  | { type: 'player_left'; slot: number; reason: string }
  | ({ type: 'input'; slot: number; seq: number } & InputValues)
  | { type: 'custom'; slot: number; payload: JsonObject }
  | { type: 'host_command'; command: HostCommand; slot?: number; roundId?: number }
  | { type: 'host_denied'; command: string; slot?: number; code: HostDeniedCode; message: string };

/** Controller input carries its sequence in the envelope, like version 1. */
export type ControllerToRoom =
  | { type: 'join'; playerToken: string; appVersion: string; name?: string }
  | ({ type: 'input'; seq: number } & InputValues)
  | { type: 'custom'; payload: JsonObject }
  | { type: 'leave' };

export type RoomToController =
  | ({ type: 'welcome'; phase: Phase; game: GameRef } & PlayerInfo)
  | { type: 'game_changed'; game: GameRef }
  | ({ type: 'phase' } & PhaseUpdate)
  | { type: 'feedback'; payload: JsonObject }
  | { type: 'error'; code: ErrorCode; message: string };

const MAX_LABEL_LENGTH = 16;
const MAX_COLOR_LENGTH = 32;
const MAX_REASON_LENGTH = 32;
const MAX_APP_VERSION_LENGTH = 32;
const MAX_COMMAND_LENGTH = 32;
const MAX_MESSAGE_LENGTH = 256;

function unknownType(type: string): Result<never> {
  return fail('unknown_type', `unknown message type ${type}`);
}

function done<T>(fields: Fields, value: T): Result<T> {
  return fields.failure ?? ok(value);
}

function token(fields: Fields, key: string): string {
  const value = fields.raw(key);
  if (typeof value !== 'string' || !TOKEN_PATTERN.test(value)) {
    fields.reject(`${key} is missing or malformed`, 'auth_failed');
    return '';
  }
  return value;
}

function phaseUpdate(fields: Fields): PhaseUpdate {
  const phase = fields.oneOf('phase', PHASES);
  const roundId = fields.nonNegativeInteger('roundId');
  if (!fields.has('timeLeftMs')) {
    return { phase, roundId };
  }
  return { phase, timeLeftMs: fields.nonNegativeInteger('timeLeftMs'), roundId };
}

/** An invalid name counts as no name; it never rejects the message (D-65). */
function optionalName(fields: Fields): { name?: string } {
  const name = normalizePlayerName(fields.raw('name'));
  return name === undefined ? {} : { name };
}

function playerInfo(fields: Fields): PlayerInfo {
  return {
    slot: fields.slot(),
    label: fields.string('label', MAX_LABEL_LENGTH),
    color: fields.string('color', MAX_COLOR_LENGTH),
    ...optionalName(fields),
  };
}

function optionalSlot(fields: Fields): { slot?: number } {
  return fields.has('slot') ? { slot: fields.slot() } : {};
}

function gameRef(fields: Fields): GameRef {
  const raw = fields.object('game');
  const game = new Fields('game', raw);
  const id = game.string('id', 48, GAME_ID_PATTERN);
  const version = game.string('version', 32, GAME_VERSION_PATTERN);
  const controller = parseControllerDefinition(raw['controller']);
  if (game.failure) {
    fields.reject(game.failure.message);
  } else if (!controller.ok) {
    fields.reject(controller.message);
  }
  return { id, version, controller: controller.ok ? controller.value : { kind: 'custom', entry: '', inputSchema: { axes: [], buttons: [] } } };
}

function input(fields: Fields, data: JsonObject): InputValues {
  const values = parseInputValues(data);
  if (!values.ok) {
    fields.reject(values.message);
    return { axes: {}, buttons: {} };
  }
  return values.value;
}

/** Parses a message from the host socket (untrusted: checked by the room). */
export function parseHostMessage({ type, data }: Envelope): Result<HostToRoom> {
  const f = new Fields(type, data);
  switch (type) {
    case 'resume':
      return done(f, { type, hostToken: token(f, 'hostToken') });
    case 'select_game':
      return done(f, { type, gameId: f.string('gameId', 48, GAME_ID_PATTERN) });
    case 'host_command': {
      const command = data['command'];
      if (typeof command !== 'string' || !(HOST_COMMANDS as readonly string[]).includes(command)) {
        return fail('not_authorized', 'host_command: unknown command');
      }
      if (command === 'kick') {
        return done(f, { type, command, slot: f.slot() });
      }
      return ok({ type, command: command as HostCommand });
    }
    case 'phase':
      return done(f, { type, ...phaseUpdate(f) });
    case 'to_player':
      return done(f, { type, slot: f.slot(), payload: f.object('payload') });
    case 'broadcast':
      return done(f, { type, payload: f.object('payload') });
    default:
      return unknownType(type);
  }
}

/** Parses a message from a controller socket (untrusted: checked by the room). */
export function parseControllerMessage({ type, seq, data }: Envelope): Result<ControllerToRoom> {
  const f = new Fields(type, data);
  switch (type) {
    case 'join': {
      const playerToken = token(f, 'playerToken');
      return done(f, { type, playerToken, appVersion: f.string('appVersion', MAX_APP_VERSION_LENGTH), ...optionalName(f) });
    }
    case 'input': {
      if (seq === undefined) {
        return fail('invalid_input', 'input: envelope seq is required');
      }
      return done(f, { type, seq, ...input(f, data) });
    }
    case 'custom': {
      const payload = f.object('payload');
      if (!f.failure && utf8ByteLength(JSON.stringify(payload)) > MAX_CUSTOM_PAYLOAD_BYTES) {
        return fail('payload_too_large', `custom: payload exceeds ${MAX_CUSTOM_PAYLOAD_BYTES} bytes`);
      }
      return done(f, { type, payload });
    }
    case 'leave':
      return ok({ type });
    default:
      return unknownType(type);
  }
}

/** Parses a message the room sent to the host (used by the host SDK). */
export function parseRoomToHost({ type, data }: Envelope): Result<RoomToHost> {
  const f = new Fields(type, data);
  switch (type) {
    case 'room_state': {
      const code = f.string('code', 5);
      if (!f.failure && !isRoomCode(code)) {
        f.reject('code is not a room code');
      }
      const gameId = f.string('gameId', 48, GAME_ID_PATTERN);
      const phase = f.oneOf('phase', PHASES);
      const roundId = f.nonNegativeInteger('roundId');
      const rawSlots = data['slots'];
      const slots: SlotInfo[] = [];
      if (!Array.isArray(rawSlots)) {
        f.reject('slots is not an array');
      } else {
        for (const raw of rawSlots) {
          const slot = new Fields('slots[]', isJsonObject(raw) ? raw : {});
          const info = { ...playerInfo(slot), connected: slot.boolean('connected'), reserved: slot.boolean('reserved') };
          if (slot.failure) {
            f.reject(slot.failure.message);
          }
          slots.push(info);
        }
      }
      return done(f, { type, code, gameId, phase, roundId, slots });
    }
    case 'player_joined':
      return done(f, { type, ...playerInfo(f) });
    case 'player_left':
      return done(f, { type, slot: f.slot(), reason: f.string('reason', MAX_REASON_LENGTH) });
    case 'input':
      return done(f, { type, slot: f.slot(), seq: f.nonNegativeInteger('seq'), ...input(f, data) });
    case 'custom':
      return done(f, { type, slot: f.slot(), payload: f.object('payload') });
    case 'host_command': {
      const command = f.oneOf('command', HOST_COMMANDS);
      const roundId = f.has('roundId') ? { roundId: f.nonNegativeInteger('roundId') } : {};
      return done(f, { type, command, ...optionalSlot(f), ...roundId });
    }
    case 'host_denied': {
      const command = f.string('command', MAX_COMMAND_LENGTH);
      const slot = optionalSlot(f);
      const code = data['code'];
      if (!isHostDeniedCode(code)) {
        f.reject('code is not a host_denied code');
      }
      const message = f.string('message', MAX_MESSAGE_LENGTH);
      return done(f, { type, command, ...slot, code: code as HostDeniedCode, message });
    }
    default:
      return unknownType(type);
  }
}

/** Parses a message the room sent to a controller (used by the controller SDK). */
export function parseRoomToController({ type, data }: Envelope): Result<RoomToController> {
  const f = new Fields(type, data);
  switch (type) {
    case 'welcome': {
      const info = playerInfo(f);
      return done(f, { type, ...info, phase: f.oneOf('phase', PHASES), game: gameRef(f) });
    }
    case 'game_changed':
      return done(f, { type, game: gameRef(f) });
    case 'phase':
      return done(f, { type, ...phaseUpdate(f) });
    case 'feedback':
      return done(f, { type, payload: f.object('payload') });
    case 'error': {
      const code = data['code'];
      if (!isErrorCode(code)) {
        f.reject('code is not an error code');
      }
      return done(f, { type, code: code as ErrorCode, message: f.string('message', MAX_MESSAGE_LENGTH) });
    }
    default:
      return unknownType(type);
  }
}

/** Serializes a message: every field except `type` goes into `data`. */
export function encodeMessage(message: HostToRoom | RoomToHost | RoomToController | Exclude<ControllerToRoom, { type: 'input' }>, seq?: number): string {
  const { type, ...data } = message;
  return encodeFrame(type, data, seq);
}

/** Serializes controller input with its sequence in the envelope. */
export function encodeControllerInput(values: InputValues, seq: number): string {
  return encodeFrame('input', { axes: values.axes, buttons: values.buttons }, seq);
}
