import type { JsonObject } from './json';

/**
 * Layout feedback (D-63): the `feedback` payload the controller shell shows for
 * games with a declarative layout, which have no controller code of their own.
 * Custom controllers receive the raw payload instead. Invalid fields are
 * ignored, not errors, so a game can add fields for a later shell.
 */
export type LayoutFeedback = {
  /** One line under the phase; an empty string clears it. */
  status?: string;
  /** A `navigator.vibrate` pattern in milliseconds. */
  vibrate?: number[];
};

export const LAYOUT_FEEDBACK_LIMITS = {
  statusLength: 64,
  vibrateEntries: 8,
  vibrateMs: 2000,
} as const;

function isVibratePattern(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= LAYOUT_FEEDBACK_LIMITS.vibrateEntries &&
    value.every(
      (entry) =>
        typeof entry === 'number' && Number.isInteger(entry) && entry >= 0 && entry <= LAYOUT_FEEDBACK_LIMITS.vibrateMs,
    )
  );
}

/** Reads the fields of a layout feedback payload that the shell can use. */
export function parseLayoutFeedback(payload: JsonObject): LayoutFeedback {
  const feedback: LayoutFeedback = {};
  const { status, vibrate } = payload;
  if (typeof status === 'string' && status.length <= LAYOUT_FEEDBACK_LIMITS.statusLength) {
    feedback.status = status;
  }
  if (isVibratePattern(vibrate)) {
    feedback.vibrate = [...vibrate];
  }
  return feedback;
}

/** Builds a layout feedback payload for `HostSdk.toPlayer` or `broadcast`. */
export function layoutFeedback(feedback: LayoutFeedback): JsonObject {
  const payload: JsonObject = {};
  if (feedback.status !== undefined) {
    payload['status'] = feedback.status;
  }
  if (feedback.vibrate !== undefined) {
    payload['vibrate'] = [...feedback.vibrate];
  }
  return payload;
}
