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

type Point = { x: number; y: number };

// Only a firm push jumps: a gentle one aims up attacks. Upwards starts well
// below 45 degrees, so running and jumping works with a diagonal push.
const JUMP_PUSH = 0.8;
const JUMP_UP = 0.6;
const JUMP_RELEASE = 0.45;

/** Whether the stick holds the jump, which it starts with a firm push up. */
export function stickJumps(held: boolean, { x, y }: Point): boolean {
  return held ? y >= JUMP_RELEASE : y >= JUMP_UP && Math.hypot(x, y) >= JUMP_PUSH;
}

/** The stick's centre, pulled along by a finger that leaves it, so moving back answers at once. */
export function followOrigin(origin: Point, finger: Point, radius: number): Point {
  const x = finger.x - origin.x;
  const y = finger.y - origin.y;
  const excess = 1 - radius / Math.max(radius, Math.hypot(x, y));
  return { x: origin.x + x * excess, y: origin.y + y * excess };
}
