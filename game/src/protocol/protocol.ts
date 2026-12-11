/**
 * Parser and validator for the server-to-game protocol (protocol.md). Port of
 * `game/scripts/game_protocol.gd`. Pure functions: no WebSocket here.
 *
 * Every result is either `{ ok: true, ... }` or `{ ok: false, error, fatal }`.
 * Fatal errors are the ones a reconnect cannot fix.
 */

export const PROTOCOL_VERSION = 1;
export const MAX_PLAYERS = 4;
export const MAX_ROUND_DURATION_MS = 3_600_000;
export const MAX_TASKS_PER_PLAYER = 100;

/**
 * Errors that a reconnect cannot fix. The server uses the same values as the
 * WebSocket close reason when it rejects the connection.
 */
export const FATAL_ERROR_CODES = ['auth_failed', 'kicked', 'protocol_mismatch'] as const;

export type Failure = { ok: false; error: string; fatal: boolean };
export type Result<T> = ({ ok: true } & T) | Failure;

export type Envelope = { type: string; data: Record<string, unknown>; seq: unknown };
export type ParsedInput = { slot: number; seq: number; steer: number; throttle: number };
export type ValidConfig = { roundDurationMs: number; tasksPerPlayer: number; maxPlayers: number };

type Data = Record<string, unknown>;

function fail(error: string, fatal = false): Failure {
  return { ok: false, error, fatal };
}

function isPlainObject(value: unknown): value is Data {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

/** Parses one WebSocket text frame into an envelope. */
export function parseEnvelope(text: string): Result<Envelope> {
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    return fail(`malformed JSON: ${reason}`);
  }
  if (!isPlainObject(message)) {
    return fail('message is not a JSON object');
  }
  return parseEnvelopeObject(message);
}

/**
 * Validates an already parsed envelope. A missing or unsupported version is
 * fatal because reconnecting cannot fix a protocol mismatch.
 */
export function parseEnvelopeObject(envelope: Data): Result<Envelope> {
  const version = envelope['v'];
  if (!isNumber(version)) {
    return fail('missing protocol version', true);
  }
  if (Math.trunc(version) !== PROTOCOL_VERSION) {
    return fail(`unsupported protocol version ${Math.trunc(version)}`, true);
  }

  const type = envelope['type'];
  if (typeof type !== 'string' || type.length === 0) {
    return fail('missing or invalid message type');
  }

  const data = envelope['data'] ?? {};
  if (!isPlainObject(data)) {
    return fail(`${type} without an object data payload`);
  }
  return { ok: true, type, data, seq: envelope['seq'] ?? null };
}

export function isFatalError(code: string): boolean {
  return (FATAL_ERROR_CODES as readonly string[]).includes(code);
}

/** Checks game_hello.protocolVersion before the game accepts the server. */
export function validateGameHello(data: Data): Result<object> {
  const version = data['protocolVersion'];
  if (!isNumber(version)) {
    return fail('game_hello is missing protocolVersion', true);
  }
  if (Math.trunc(version) !== PROTOCOL_VERSION) {
    return fail(
      `game_hello protocolVersion ${Math.trunc(version)} does not match ${PROTOCOL_VERSION}`,
      true,
    );
  }
  return { ok: true };
}

/** Validates the configuration values used to size the session. */
export function validateConfig(data: Data): Result<ValidConfig> {
  const round = data['roundDurationMs'];
  if (!isNumber(round)) {
    return fail('config is missing roundDurationMs', true);
  }
  const roundMs = Math.trunc(round);
  if (roundMs <= 0 || roundMs > MAX_ROUND_DURATION_MS) {
    return fail(`config roundDurationMs is out of range: ${roundMs}`, true);
  }

  const tasks = data['tasksPerPlayer'];
  if (!isNumber(tasks)) {
    return fail('config is missing tasksPerPlayer', true);
  }
  const tasksPerPlayer = Math.trunc(tasks);
  if (tasksPerPlayer <= 0 || tasksPerPlayer > MAX_TASKS_PER_PLAYER) {
    return fail(`config tasksPerPlayer is out of range: ${tasksPerPlayer}`, true);
  }

  const players = data['maxPlayers'];
  if (!isNumber(players)) {
    return fail('config is missing maxPlayers', true);
  }
  const maxPlayers = Math.trunc(players);
  if (maxPlayers < 1 || maxPlayers > MAX_PLAYERS) {
    return fail(`config maxPlayers is out of range: ${maxPlayers}`, true);
  }

  return { ok: true, roundDurationMs: roundMs, tasksPerPlayer, maxPlayers };
}

/**
 * Validates one forwarded input sample. Slot and sequence are required so the
 * game can map input to the right car and drop duplicates.
 */
export function parseInput(data: Data): Result<ParsedInput> {
  const slotRaw = data['slot'];
  if (!isNumber(slotRaw)) {
    return fail('input is missing slot');
  }
  const slot = Math.trunc(slotRaw);
  if (slot < 1 || slot > MAX_PLAYERS) {
    return fail(`input slot is out of range: ${slot}`);
  }

  const seqRaw = data['seq'];
  if (!isNumber(seqRaw)) {
    return fail('input is missing seq');
  }
  const seq = Math.trunc(seqRaw);
  if (seq < 0) {
    return fail('input seq must be non-negative');
  }

  const steer = readAxis(data, 'steer');
  if (!steer.ok) {
    return steer;
  }
  const throttle = readAxis(data, 'throttle');
  if (!throttle.ok) {
    return throttle;
  }

  return { ok: true, slot, seq, steer: steer.value, throttle: throttle.value };
}

/**
 * Reads one optional axis. A missing or null value is neutral. Non-numeric and
 * non-finite values are rejected; valid values are clamped to [-1, 1].
 */
export function readAxis(data: Data, key: string): Result<{ value: number }> {
  if (!(key in data)) {
    return { ok: true, value: 0 };
  }
  const value = data[key];
  if (value === null || value === undefined) {
    return { ok: true, value: 0 };
  }
  if (!isNumber(value)) {
    return fail(`${key} is not numeric`);
  }
  if (!Number.isFinite(value)) {
    return fail(`${key} is not finite`);
  }
  return { ok: true, value: Math.min(1, Math.max(-1, value)) };
}
