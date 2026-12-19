import { isFatalError, type FailureCode } from './errors';

/**
 * Every parser returns either `{ ok: true, value }` or a failure with a
 * protocol code. `fatal` failures cannot be fixed by reconnecting.
 */
export type Failure = { ok: false; code: FailureCode; message: string; fatal: boolean };
export type Result<T> = { ok: true; value: T } | Failure;

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail(code: FailureCode, message: string): Failure {
  return { ok: false, code, message, fatal: isFatalError(code) };
}
