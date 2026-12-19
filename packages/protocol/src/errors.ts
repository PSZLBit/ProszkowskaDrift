/** Error codes sent in `error` messages (protocol v1 codes plus v2 additions). */
export const ERROR_CODES = [
  'auth_failed',
  'token_in_use',
  'invalid_input',
  'rate_limited',
  'protocol_mismatch',
  'game_unavailable',
  'kicked',
  'internal_error',
  'room_not_found',
  'room_full',
  'host_gone',
  'game_not_found',
  'payload_too_large',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Codes sent in `host_denied` when the room rejects a host command. */
export const HOST_DENIED_CODES = ['no_players', 'invalid_phase', 'not_authorized'] as const;
export type HostDeniedCode = (typeof HOST_DENIED_CODES)[number];

/**
 * A parser failure. `unknown_type` is not sent to anyone: the message is
 * dropped (protocol-v2.md, Envelope).
 */
export type FailureCode = ErrorCode | HostDeniedCode | 'unknown_type';

/** Errors that a reconnect cannot fix; the client stops retrying. */
export const FATAL_ERROR_CODES: readonly ErrorCode[] = [
  'auth_failed',
  'kicked',
  'protocol_mismatch',
  'room_not_found',
  'host_gone',
];

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

export function isHostDeniedCode(value: unknown): value is HostDeniedCode {
  return typeof value === 'string' && (HOST_DENIED_CODES as readonly string[]).includes(value);
}

export function isFatalError(code: string): boolean {
  return (FATAL_ERROR_CODES as readonly string[]).includes(code);
}
