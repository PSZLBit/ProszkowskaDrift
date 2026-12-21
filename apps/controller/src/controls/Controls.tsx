import type { Control } from '@pd/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ControlState } from '../inputState';
import { axisValue, dpadButtons, joystickValue, sliderValue } from './geometry';
import { capture, center, onPageHidden } from './pointer';

export type ControlProps = {
  control: Control;
  state: ControlState;
  onState: (id: string, state: ControlState) => void;
  onPress?: () => void;
};

type DragHandlers = {
  start: (element: HTMLElement, event: PointerEvent) => void;
  move: (element: HTMLElement, event: PointerEvent) => void;
  end: () => void;
};

/** Runs the latest `release` when the page loses focus or is hidden. */
function useReleaseOnPageHidden(release: () => void): void {
  const latest = useRef(release);
  latest.current = release;
  useEffect(() => onPageHidden(() => latest.current()), []);
}

/**
 * One finger per drag control: the first pointer owns it until released. A
 * lost pointer capture or a hidden page also releases it, so a missed
 * `pointerup` cannot leave the control held or deaf to new touches. `held` is
 * for the control's look only.
 */
function useDrag(handlers: DragHandlers) {
  const owner = useRef<number | undefined>(undefined);
  const [held, setHeld] = useState(false);
  const releasePointer = (event: PointerEvent) => {
    if (event.pointerId === owner.current) {
      owner.current = undefined;
      setHeld(false);
      handlers.end();
    }
  };
  useReleaseOnPageHidden(() => {
    if (owner.current !== undefined) {
      owner.current = undefined;
      setHeld(false);
      handlers.end();
    }
  });
  const on = {
    onPointerDown: (event: PointerEvent) => {
      if (owner.current !== undefined) {
        return;
      }
      owner.current = event.pointerId;
      setHeld(true);
      const element = event.currentTarget as HTMLElement;
      capture(element, event.pointerId);
      handlers.start(element, event);
      event.preventDefault();
    },
    onPointerMove: (event: PointerEvent) => {
      if (event.pointerId === owner.current) {
        handlers.move(event.currentTarget as HTMLElement, event);
      }
    },
    onPointerUp: releasePointer,
    onPointerCancel: releasePointer,
    onLostPointerCapture: releasePointer,
  };
  return { held, on };
}

export function ButtonControl({ control, state, onState, onPress }: ControlProps) {
  const pointers = useRef(new Set<number>());
  const pressed = state.kind === 'button' && state.pressed;
  const release = (event: PointerEvent) => {
    if (pointers.current.delete(event.pointerId) && pointers.current.size === 0) {
      onState(control.id, { kind: 'button', pressed: false });
    }
  };
  useReleaseOnPageHidden(() => {
    if (pointers.current.size > 0) {
      pointers.current.clear();
      onState(control.id, { kind: 'button', pressed: false });
    }
  });
  return (
    <button
      type="button"
      class={`control button${pressed ? ' pressed' : ''}`}
      data-control={control.id}
      aria-label={control.id}
      aria-pressed={pressed}
      onPointerDown={(event) => {
        capture(event.currentTarget, event.pointerId);
        pointers.current.add(event.pointerId);
        if (pointers.current.size === 1) {
          onState(control.id, { kind: 'button', pressed: true });
          onPress?.();
        }
        event.preventDefault();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span>{controlLabel(control.id)}</span>
    </button>
  );
}

/** A control id as a button label, in sentence case: `forward` → `Forward`. */
export function controlLabel(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

export function AxisControl({ control, state, onState }: ControlProps) {
  const value = state.kind === 'axis' ? state.value : 0;
  const update = (element: HTMLElement, event: PointerEvent) => {
    const rect = element.getBoundingClientRect();
    onState(control.id, { kind: 'axis', value: axisValue(event.clientX - center(element).x, rect.width / 2) });
  };
  const { held, on } = useDrag({ start: update, move: update, end: () => onState(control.id, { kind: 'axis', value: 0 }) });
  return (
    <div class={`control axis${held ? ' held' : ''}`} data-control={control.id} role="slider" aria-label={control.id} aria-valuemin={-1} aria-valuemax={1} aria-valuenow={value} {...on}>
      <div class="knob" style={{ left: `${50 + value * 50}%` }} />
    </div>
  );
}

export function SliderControl({ control, state, onState }: ControlProps) {
  const value = state.kind === 'axis' ? state.value : 0;
  const update = (element: HTMLElement, event: PointerEvent) => {
    const rect = element.getBoundingClientRect();
    onState(control.id, { kind: 'axis', value: sliderValue(event.clientX - rect.left, rect.width) });
  };
  const { held, on } = useDrag({ start: update, move: update, end: () => {} });
  return (
    <div class={`control slider${held ? ' held' : ''}`} data-control={control.id} role="slider" aria-label={control.id} aria-valuemin={0} aria-valuemax={1} aria-valuenow={value} {...on}>
      <div class="fill" style={{ width: `${value * 100}%` }} />
    </div>
  );
}

export function JoystickControl({ control, state, onState }: ControlProps) {
  const { x, y } = state.kind === 'joystick' ? state : { x: 0, y: 0 };
  const update = (element: HTMLElement, event: PointerEvent) => {
    const origin = center(element);
    const radius = element.getBoundingClientRect().width / 2;
    onState(control.id, { kind: 'joystick', ...joystickValue(event.clientX - origin.x, event.clientY - origin.y, radius) });
  };
  const { held, on } = useDrag({ start: update, move: update, end: () => onState(control.id, { kind: 'joystick', x: 0, y: 0 }) });
  return (
    <div class={`control joystick${held ? ' held' : ''}`} data-control={control.id} aria-label={control.id} {...on}>
      <div class="knob" style={{ left: `${50 + x * 50}%`, top: `${50 - y * 50}%` }} />
    </div>
  );
}

export function DpadControl({ control, state, onState, onPress }: ControlProps) {
  const buttons = state.kind === 'dpad' ? state : { up: false, down: false, left: false, right: false };
  const update = (element: HTMLElement, event: PointerEvent) => {
    const origin = center(element);
    const radius = element.getBoundingClientRect().width / 2;
    const next = dpadButtons(event.clientX - origin.x, event.clientY - origin.y, radius);
    const added = (['up', 'down', 'left', 'right'] as const).some((key) => next[key] && !buttons[key]);
    onState(control.id, { kind: 'dpad', ...next });
    if (added) {
      onPress?.();
    }
  };
  const { held, on } = useDrag({
    start: update,
    move: update,
    end: () => onState(control.id, { kind: 'dpad', up: false, down: false, left: false, right: false }),
  });
  return (
    <div class={`control dpad${held ? ' held' : ''}`} data-control={control.id} aria-label={control.id} {...on}>
      {(['up', 'down', 'left', 'right'] as const).map((key) => (
        <span key={key} class={`arrow ${key}${buttons[key] ? ' pressed' : ''}`} />
      ))}
    </div>
  );
}
