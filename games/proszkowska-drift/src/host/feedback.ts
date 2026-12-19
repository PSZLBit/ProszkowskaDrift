/**
 * Per-player feedback texts for the phone shell's layout feedback (D-63).
 * Every message from the host page counts against the room's request budget,
 * so the game sends feedback only on changes and throttles collision buzzes.
 */
import type { LayoutFeedback } from '@pd/protocol';

/** At most one collision buzz per slot in this window. */
export const COLLISION_BUZZ_MS = 500;
export const COLLISION_VIBRATE = [40];
export const PARKED_VIBRATE = [80, 40, 80, 40, 160];

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function spotFeedback(spotLabel: string): LayoutFeedback {
  return { status: `Park in ${spotLabel}` };
}

export function parkedFeedback(points: number): LayoutFeedback {
  return { status: `Parked! +${points}`, vibrate: [...PARKED_VIBRATE] };
}

export function rankFeedback(rank: number, score: number): LayoutFeedback {
  return { status: `${ordinal(rank)} · ${score} pts` };
}

export class CollisionThrottle {
  private readonly last = new Map<number, number>();

  allow(slot: number, nowMs: number): boolean {
    const previous = this.last.get(slot);
    if (previous !== undefined && nowMs - previous < COLLISION_BUZZ_MS) {
      return false;
    }
    this.last.set(slot, nowMs);
    return true;
  }

  reset(): void {
    this.last.clear();
  }
}
