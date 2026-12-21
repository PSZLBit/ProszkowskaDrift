const DEAD_ZONE = 0.15;
/** Longer than the shell's 34 ms send interval, so no tap falls between two messages. */
export const MIN_PRESS_MS = 50;
/** Also longer than the send interval, so the gap between two taps is sent too. */
export const MIN_RELEASE_MS = 40;

const round2 = (value: number) => Math.round(value * 100) / 100 || 0;

/** Stick position from the finger's offset to where it touched down: x right, y up, inside the unit circle. */
export function stickValue(offsetX: number, offsetY: number, radius: number): { x: number; y: number } {
  const x = offsetX / radius;
  const y = -offsetY / radius;
  const length = Math.hypot(x, y);
  if (length < DEAD_ZONE) return { x: 0, y: 0 };
  const scale = Math.max(1, length);
  return { x: round2(x / scale), y: round2(y / scale) };
}

/**
 * A pad button that several fingers may hold. Each press lasts at least
 * `MIN_PRESS_MS` and each release at least `MIN_RELEASE_MS`, because the shell
 * sends only the latest state and would merge two fast taps into one.
 */
export class HeldButton {
  private readonly pointers = new Set<number>();
  private changedAt = Number.NEGATIVE_INFINITY;
  private held = false;
  /** Changes still to report, alternating and at most three. */
  private waiting: boolean[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly onChange: (held: boolean) => void) {}

  press(pointerId: number): void {
    this.pointers.add(pointerId);
    if (this.pointers.size > 1) return;
    // A third tap within the wait joins the second, so the button never lags behind.
    if (this.waiting.length > 1) this.waiting.pop();
    else this.waiting.push(true);
    this.report();
  }

  release(pointerId: number): void {
    if (!this.pointers.delete(pointerId) || this.pointers.size > 0) return;
    this.waiting.push(false);
    this.report();
  }

  clear(): void {
    this.pointers.clear();
    this.waiting = [];
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.held) this.change(false);
  }

  private report(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const next = this.waiting[0];
    if (next === undefined) return;
    const rest = this.changedAt + (this.held ? MIN_PRESS_MS : MIN_RELEASE_MS) - Date.now();
    if (rest > 0) {
      this.timer = setTimeout(() => this.report(), rest);
      return;
    }
    this.waiting.shift();
    this.change(next);
    this.report();
  }

  private change(held: boolean): void {
    this.held = held;
    this.changedAt = Date.now();
    this.onChange(held);
  }
}
