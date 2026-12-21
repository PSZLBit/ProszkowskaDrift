const DEAD_ZONE = 0.15;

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
