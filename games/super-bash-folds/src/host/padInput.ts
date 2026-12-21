import type { InputValues } from '@pd/protocol';
import type { ActionName, InputFrame } from '../engine/contracts';

/** The pad's buttons, named after the engine actions they trigger. */
export const PAD_BUTTONS = ['attack', 'special', 'jump', 'shield', 'grab'] as const satisfies readonly ActionName[];

// The upstream gamepad thresholds: a direction needs a firmer push to start than to hold.
const DIRECTION_PRESS = 0.52;
const DIRECTION_RELEASE = 0.36;

/**
 * One phone's input as engine frames. Messages arrive between simulation steps,
 * so presses and releases are collected until the next `take`; a quick tap is
 * never lost.
 */
export class PadInput {
  private held = new Set<ActionName>();
  private pressed = new Set<ActionName>();
  private released = new Set<ActionName>();
  private direction = { x: 0, y: 0 };

  update({ axes, buttons }: InputValues): void {
    const x = axes['stick.x'] ?? 0;
    const y = axes['stick.y'] ?? 0;
    const next = new Set<ActionName>();
    const directions = [['left', -x], ['right', x], ['up', y], ['down', -y]] as const;
    for (const [action, value] of directions) {
      if (value >= (this.held.has(action) ? DIRECTION_RELEASE : DIRECTION_PRESS)) next.add(action);
    }
    for (const action of PAD_BUTTONS) {
      if (buttons[action]) next.add(action);
    }
    for (const action of next) if (!this.held.has(action)) this.pressed.add(action);
    for (const action of this.held) if (!next.has(action)) this.released.add(action);
    this.held = next;
    this.direction = { x, y };
  }

  /** The current frame; its presses and releases are reported only once. */
  take(): InputFrame {
    const frame: InputFrame = {
      held: new Set(this.held),
      pressed: this.pressed,
      released: this.released,
      direction: { ...this.direction },
      analog: true,
    };
    this.pressed = new Set();
    this.released = new Set();
    return frame;
  }

  clear(): void {
    this.held = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.direction = { x: 0, y: 0 };
  }
}
