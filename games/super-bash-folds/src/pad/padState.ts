const DEAD_ZONE = 0.15;
/** Longer than the shell's 34 ms send interval, so no tap falls between two messages. */
export const MIN_PRESS_MS = 50;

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

/** A pad button that several fingers may hold; each press lasts at least `MIN_PRESS_MS`. */
export class HeldButton {
  private readonly pointers = new Set<number>();
  private pressedAt = 0;
  private held = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly onChange: (held: boolean) => void) {}

  press(pointerId: number): void {
    this.pointers.add(pointerId);
    if (this.pointers.size > 1) return;
    if (this.held) this.letGo();
    this.held = true;
    this.pressedAt = Date.now();
    this.onChange(true);
  }

  release(pointerId: number): void {
    if (!this.pointers.delete(pointerId) || this.pointers.size > 0) return;
    const rest = this.pressedAt + MIN_PRESS_MS - Date.now();
    if (rest <= 0) this.letGo();
    else this.timer = setTimeout(() => this.letGo(), rest);
  }

  clear(): void {
    this.pointers.clear();
    this.letGo();
  }

  private letGo(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.held) return;
    this.held = false;
    this.onChange(false);
  }
}
