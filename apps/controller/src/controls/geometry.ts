/**
 * Pure control math (D-60). Offsets are screen pixels relative to the
 * control's center (or the track start for sliders). Values are rounded to two
 * decimals so finger jitter does not count as a change.
 */
const JOYSTICK_DEAD_ZONE = 0.15;
const DPAD_DEAD_ZONE = 0.3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** `axis-x`: -1 (left) … 1 (right); the component returns it to 0 on release. */
export function axisValue(offsetX: number, halfWidth: number): number {
  return round2(clamp(offsetX / halfWidth, -1, 1));
}

/** `slider`: 0 … 1 along the track; it keeps its value on release. */
export function sliderValue(position: number, length: number): number {
  return round2(clamp(position / length, 0, 1));
}

/** `joystick`: x right positive, y up positive, inside the unit circle, with a dead zone. */
export function joystickValue(offsetX: number, offsetY: number, radius: number): { x: number; y: number } {
  let x = offsetX / radius;
  let y = -offsetY / radius;
  const length = Math.hypot(x, y);
  if (length < JOYSTICK_DEAD_ZONE) {
    return { x: 0, y: 0 };
  }
  if (length > 1) {
    x /= length;
    y /= length;
  }
  return { x: round2(x), y: round2(y) };
}

export type DpadButtons = { up: boolean; down: boolean; left: boolean; right: boolean };

/** `dpad`: eight 45° sectors, so a diagonal presses two buttons. */
export function dpadButtons(offsetX: number, offsetY: number, radius: number): DpadButtons {
  const result = { up: false, down: false, left: false, right: false };
  if (Math.hypot(offsetX, offsetY) < radius * DPAD_DEAD_ZONE) {
    return result;
  }
  const sector = (Math.round(Math.atan2(-offsetY, offsetX) / (Math.PI / 4)) + 8) % 8;
  result.right = sector === 7 || sector === 0 || sector === 1;
  result.up = sector >= 1 && sector <= 3;
  result.left = sector >= 3 && sector <= 5;
  result.down = sector >= 5 && sector <= 7;
  return result;
}
