/**
 * Latest validated input per player slot. Port of `game/scripts/slot_input_store.gd`.
 *
 * One store is shared by the single server connection and all four cars. Each
 * slot has its own timeout and sequence, so one player leaving or being kicked
 * cannot stop the other cars.
 */

export const INPUT_TIMEOUT_MS = 500;
export const MAX_PLAYERS = 4;

export interface SlotInput {
  steer: number;
  throttle: number;
}

interface SlotState {
  steer: number;
  throttle: number;
  seq: number;
  lastMs: number;
}

const NEUTRAL: SlotInput = Object.freeze({ steer: 0, throttle: 0 }) as SlotInput;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class SlotInputStore {
  private readonly states = new Map<number, SlotState>();

  /**
   * Stores a validated sample. Returns false for an invalid slot or a stale
   * sequence. The caller resets a slot on player_joined, which handles the
   * sequence reset that follows a controller reconnect.
   */
  setInput(slot: number, steer: number, throttle: number, seq: number, nowMs: number): boolean {
    if (!Number.isInteger(slot) || slot < 1 || slot > MAX_PLAYERS) {
      return false;
    }
    const current = this.states.get(slot);
    if (current !== undefined && seq >= 0 && current.seq >= seq) {
      return false;
    }
    this.states.set(slot, {
      steer: clamp(steer, -1, 1),
      throttle: clamp(throttle, -1, 1),
      seq,
      lastMs: nowMs,
    });
    return true;
  }

  /**
   * Latest (steer, throttle) for a slot, or neutral input when the slot has no
   * sample or its sample is at least INPUT_TIMEOUT_MS old.
   */
  getInput(slot: number, nowMs: number): SlotInput {
    const state = this.states.get(slot);
    if (state === undefined || nowMs - state.lastMs >= INPUT_TIMEOUT_MS) {
      return { ...NEUTRAL };
    }
    return { steer: state.steer, throttle: state.throttle };
  }

  /** True when the slot has a sample inside the timeout window, including a neutral one. */
  hasRecentInput(slot: number, nowMs: number): boolean {
    const state = this.states.get(slot);
    return state !== undefined && nowMs - state.lastMs < INPUT_TIMEOUT_MS;
  }

  getLastSeq(slot: number): number {
    return this.states.get(slot)?.seq ?? -1;
  }

  clearSlot(slot: number): void {
    this.states.delete(slot);
  }

  clearAll(): void {
    this.states.clear();
  }

  activeSlots(nowMs: number): number[] {
    return [...this.states.keys()]
      .filter((slot) => this.hasRecentInput(slot, nowMs))
      .sort((a, b) => a - b);
  }
}
