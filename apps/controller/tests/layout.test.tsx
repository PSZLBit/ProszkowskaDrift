import type { Control } from '@pd/protocol';
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from '../src/controls/Layout';
import { neutralStates, toInputValues, type ControlState } from '../src/inputState';

const LAYOUT = {
  controls: [
    { id: 'left', type: 'button', zone: 'left' },
    { id: 'right', type: 'button', zone: 'left' },
    { id: 'stick', type: 'joystick', zone: 'center' },
    { id: 'pad', type: 'dpad', zone: 'center' },
    { id: 'steer', type: 'axis-x', zone: 'right' },
    { id: 'throttle', type: 'slider', zone: 'right' },
  ] satisfies Control[],
};

let root: HTMLDivElement;
let latest: ReturnType<typeof toInputValues>;
let presses = 0;

function Harness() {
  const [states, setStates] = useState<Record<string, ControlState>>(() => neutralStates(LAYOUT));
  latest = toInputValues(LAYOUT, states);
  return (
    <Layout
      layout={LAYOUT}
      states={states}
      onState={(id, state) => setStates((current) => ({ ...current, [id]: state }))}
      onPress={() => presses++}
    />
  );
}

function el(id: string): HTMLElement {
  return root.querySelector(`[data-control="${id}"]`)!;
}

/** Gives a control a 200×200 box at (x, y) so pointer math has real sizes. */
function place(id: string, x: number, y: number): void {
  el(id).getBoundingClientRect = () =>
    ({ left: x, top: y, width: 200, height: 200, right: x + 200, bottom: y + 200, x, y, toJSON: () => ({}) }) as DOMRect;
}

function pointer(id: string, type: string, pointerId: number, clientX = 0, clientY = 0): void {
  act(() => {
    el(id).dispatchEvent(new PointerEvent(type, { pointerId, clientX, clientY, bubbles: true, cancelable: true }));
  });
}

/** Lets the shortest press and release pass (`HeldButton`). */
function settle(): void {
  act(() => void vi.advanceTimersByTime(100));
}

beforeEach(() => {
  vi.useFakeTimers();
  presses = 0;
  root = document.createElement('div');
  document.body.append(root);
  act(() => render(<Harness />, root));
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  vi.useRealTimers();
});

describe('Layout', () => {
  it('places controls in their zones in manifest order', () => {
    const zones = Object.fromEntries(
      [...root.querySelectorAll<HTMLElement>('[data-zone]')].map((zone) => [
        zone.dataset['zone'],
        [...zone.querySelectorAll<HTMLElement>('[data-control]')].map((control) => control.dataset['control']),
      ]),
    );
    expect(zones).toEqual({ left: ['left', 'right'], center: ['stick', 'pad'], right: ['steer', 'throttle'] });
  });

  it('stacks only the zones the layout names (D-74)', () => {
    const stacked = () => [...root.querySelectorAll<HTMLElement>('.zone-stacked')].map((zone) => zone.dataset['zone']);
    expect(stacked()).toEqual([]);
    act(() => render(<Layout layout={{ ...LAYOUT, stacked: ['right'] }} states={neutralStates(LAYOUT)} onState={() => {}} />, root));
    expect(stacked()).toEqual(['right']);
  });

  it('handles two fingers on two buttons at once', () => {
    pointer('left', 'pointerdown', 1);
    pointer('right', 'pointerdown', 2);
    expect(latest.buttons).toMatchObject({ left: true, right: true });
    expect(presses).toBe(2);
    settle();
    pointer('left', 'pointerup', 1);
    expect(latest.buttons).toMatchObject({ left: false, right: true });
    pointer('right', 'pointercancel', 2);
    expect(latest.buttons).toMatchObject({ left: false, right: false });
  });

  it('keeps a button pressed until its last finger lifts', () => {
    pointer('left', 'pointerdown', 1);
    pointer('left', 'pointerdown', 2);
    settle();
    pointer('left', 'pointerup', 1);
    expect(latest.buttons['left']).toBe(true);
    pointer('left', 'pointerup', 2);
    expect(latest.buttons['left']).toBe(false);
  });

  it('keeps a very short tap pressed long enough to be sent', () => {
    pointer('left', 'pointerdown', 1);
    pointer('left', 'pointerup', 1);
    act(() => void vi.advanceTimersByTime(40));
    expect(latest.buttons['left']).toBe(true);
    settle();
    expect(latest.buttons['left']).toBe(false);
    expect(presses).toBe(1);
  });

  it('drives the joystick with its own finger and springs back on release', () => {
    place('stick', 0, 0);
    pointer('stick', 'pointerdown', 7, 100, 100);
    pointer('stick', 'pointermove', 7, 200, 100);
    pointer('stick', 'pointermove', 8, 0, 0);
    expect(latest.axes).toMatchObject({ 'stick.x': 1, 'stick.y': 0 });
    pointer('stick', 'pointermove', 7, 100, 0);
    expect(latest.axes).toMatchObject({ 'stick.x': 0, 'stick.y': 1 });
    pointer('stick', 'pointerup', 7);
    expect(latest.axes).toMatchObject({ 'stick.x': 0, 'stick.y': 0 });
  });

  it.each(['stick', 'pad', 'steer', 'throttle'])('marks %s as held only while its finger is down', async (id) => {
    const held = () => root.querySelector(`[data-control="${id}"]`)!.classList.contains('held');
    place(id, 0, 0);
    expect(held()).toBe(false);
    pointer(id, 'pointerdown', 4, 150, 100);
    await vi.waitFor(() => expect(held()).toBe(true));
    pointer(id, 'pointerup', 4);
    await vi.waitFor(() => expect(held()).toBe(false));
    pointer(id, 'pointerdown', 5, 150, 100);
    await vi.waitFor(() => expect(held()).toBe(true));
    window.dispatchEvent(new Event('blur'));
    await vi.waitFor(() => expect(held()).toBe(false));
  });

  it('presses dpad diagonals and releases them together', () => {
    place('pad', 0, 0);
    pointer('pad', 'pointerdown', 3, 180, 20);
    expect(latest.buttons).toMatchObject({ 'pad.up': true, 'pad.right': true, 'pad.down': false, 'pad.left': false });
    pointer('pad', 'pointerup', 3);
    expect(latest.buttons).toMatchObject({ 'pad.up': false, 'pad.right': false });
  });

  it('springs the axis back but keeps the slider', () => {
    place('steer', 0, 0);
    place('throttle', 0, 0);
    pointer('steer', 'pointerdown', 4, 50, 100);
    pointer('throttle', 'pointerdown', 5, 150, 100);
    expect(latest.axes).toMatchObject({ steer: -0.5, throttle: 0.75 });
    pointer('steer', 'pointerup', 4);
    pointer('throttle', 'pointerup', 5);
    expect(latest.axes).toMatchObject({ steer: 0, throttle: 0.75 });
  });

  it('releases a button whose finger lost pointer capture without a pointerup', () => {
    pointer('left', 'pointerdown', 1);
    pointer('left', 'lostpointercapture', 1);
    settle();
    expect(latest.buttons['left']).toBe(false);
    pointer('left', 'pointerdown', 2);
    pointer('left', 'pointerup', 2);
    settle();
    expect(latest.buttons['left']).toBe(false);
  });

  it('frees a drag control whose finger lost pointer capture', () => {
    place('stick', 0, 0);
    pointer('stick', 'pointerdown', 7, 200, 100);
    pointer('stick', 'lostpointercapture', 7);
    expect(latest.axes).toMatchObject({ 'stick.x': 0, 'stick.y': 0 });
    pointer('stick', 'pointerdown', 9, 100, 0);
    expect(latest.axes).toMatchObject({ 'stick.x': 0, 'stick.y': 1 });
  });

  it('releases every held control when the page loses focus, but keeps the slider', () => {
    place('stick', 0, 0);
    place('pad', 0, 0);
    place('steer', 0, 0);
    place('throttle', 0, 0);
    pointer('left', 'pointerdown', 1);
    pointer('stick', 'pointerdown', 2, 200, 100);
    pointer('pad', 'pointerdown', 3, 180, 20);
    pointer('steer', 'pointerdown', 4, 50, 100);
    pointer('throttle', 'pointerdown', 5, 150, 100);
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(latest.buttons).toMatchObject({ left: false, 'pad.up': false, 'pad.right': false });
    expect(latest.axes).toMatchObject({ 'stick.x': 0, 'stick.y': 0, steer: 0, throttle: 0.75 });
    pointer('left', 'pointerdown', 6);
    pointer('left', 'pointerup', 6);
    settle();
    expect(latest.buttons['left']).toBe(false);
  });

  it('releases held controls when the page is hidden', () => {
    pointer('left', 'pointerdown', 1);
    const visibility = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
    } finally {
      delete (document as { visibilityState?: unknown }).visibilityState;
      if (!visibility) {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      }
    }
    expect(latest.buttons['left']).toBe(false);
  });
});
