import { MAX_FRAME_BYTES, PROTOCOL_VERSION } from './constants';
import { isJsonObject, isNonNegativeInteger, utf8ByteLength, type JsonObject } from './json';
import { fail, ok, type Result } from './result';

/** A parsed frame: `{"v": 2, "type": ..., "seq"?: ..., "data": {...}}`. */
export type Envelope = { type: string; seq?: number; data: JsonObject };

/**
 * Parses one WebSocket text frame. Unknown envelope fields are ignored. A
 * missing or different version is a fatal `protocol_mismatch`.
 */
export function parseFrame(text: string): Result<Envelope> {
  if (utf8ByteLength(text) > MAX_FRAME_BYTES) {
    return fail('payload_too_large', `frame exceeds ${MAX_FRAME_BYTES} bytes`);
  }
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return fail('invalid_input', 'malformed JSON');
  }
  if (!isJsonObject(message)) {
    return fail('invalid_input', 'frame is not a JSON object');
  }

  if (message['v'] !== PROTOCOL_VERSION) {
    return fail('protocol_mismatch', `unsupported protocol version, expected ${PROTOCOL_VERSION}`);
  }

  const type = message['type'];
  if (typeof type !== 'string' || type.length === 0) {
    return fail('invalid_input', 'missing or invalid message type');
  }

  const data = message['data'] === undefined ? {} : message['data'];
  if (!isJsonObject(data)) {
    return fail('invalid_input', `${type} data is not an object`);
  }

  const seq = message['seq'];
  if (seq === undefined) {
    return ok({ type, data });
  }
  if (!isNonNegativeInteger(seq)) {
    return fail('invalid_input', `${type} seq is not a non-negative integer`);
  }
  return ok({ type, seq, data });
}

/** Serializes one message as a version 2 frame. */
export function encodeFrame(type: string, data: object, seq?: number): string {
  return JSON.stringify(seq === undefined ? { v: PROTOCOL_VERSION, type, data } : { v: PROTOCOL_VERSION, type, seq, data });
}
