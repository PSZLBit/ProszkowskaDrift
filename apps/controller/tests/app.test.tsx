import type { ControllerSdk } from '@pd/sdk';
import { ControllerConnection } from '@pd/sdk';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import type { Device } from '../src/device';

class FakeSocket {
  static last: FakeSocket;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  frames() {
    return this.sent.filter((text) => text !== 'ping').map((text) => JSON.parse(text) as { type: string; seq?: number; data: Record<string, unknown> });
  }
}

const LAYOUT_GAME = {
  id: 'proszkowska-drift',
  version: '1.0.0',
  controller: {
    kind: 'layout',
    layout: {
      orientation: 'landscape',
      controls: [
        { id: 'left', type: 'button', zone: 'left' },
        { id: 'forward', type: 'button', zone: 'right' },
      ],
    },
  },
};
const CUSTOM_GAME = {
  id: 'fixture-game',
  version: '1.0.0',
  controller: { kind: 'custom', entry: 'controller.ts', inputSchema: { axes: ['tilt'], buttons: [] } },
};

let root: HTMLDivElement;
let device: { [K in keyof Device]: ReturnType<typeof vi.fn> };
let mounted: ControllerSdk | undefined;
let unmounts = 0;
const fixture = {
  mount: (element: HTMLElement, sdk: ControllerSdk) => {
    mounted = sdk;
    element.textContent = 'custom pad';
  },
  unmount: () => {
    unmounts++;
  },
};

function server(type: string, data: object) {
  act(() => FakeSocket.last.onmessage?.({ data: JSON.stringify({ v: 2, type, data }) }));
}

function show(code: string | undefined) {
  act(() =>
    render(
      <App
        code={code}
        createConnection={() =>
          new ControllerConnection({
            url: 'wss://pd.example.com/ws/play/K7M2Q',
            playerToken: 'player-token-0123456789',
            appVersion: '0.1.0',
            createSocket: () => new FakeSocket(),
          })
        }
        device={device as unknown as Device}
        registry={{ 'fixture-game/controller.ts': async () => ({ default: fixture }) }}
      />,
      root,
    ),
  );
}

function tapJoin() {
  act(() => root.querySelector<HTMLButtonElement>('button.join')!.click());
  act(() => {
    FakeSocket.last.readyState = 1;
    FakeSocket.last.onopen?.();
  });
}

function join() {
  tapJoin();
  server('welcome', { slot: 2, label: 'P2', color: 'blue', phase: 'attract', game: LAYOUT_GAME });
}

beforeEach(() => {
  vi.useFakeTimers();
  mounted = undefined;
  unmounts = 0;
  device = { enterFullscreen: vi.fn(), lockOrientation: vi.fn(), unlockOrientation: vi.fn(), keepAwake: vi.fn(), vibrate: vi.fn() };
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  vi.useRealTimers();
});

describe('App', () => {
  it('explains an invalid link', () => {
    show(undefined);
    expect(root.textContent).toContain('no valid room code');
  });

  it('joins after the tap, going fullscreen and keeping the screen awake', () => {
    show('K7M2Q');
    expect(root.textContent).toContain('You’re joining room');
    expect(root.querySelector('[aria-label="Room code K7M2Q"]')?.textContent).toBe('K7M2Q');
    tapJoin();
    expect(device.enterFullscreen).toHaveBeenCalled();
    expect(device.keepAwake).toHaveBeenCalled();
    expect(FakeSocket.last.frames()[0]).toEqual({
      v: 2,
      type: 'join',
      data: { playerToken: 'player-token-0123456789', appVersion: '0.1.0' },
    });
    expect(root.textContent).toContain('Connecting');
  });

  it('sends the typed name and shows the name the room stored (D-65)', () => {
    show('K7M2Q');
    const field = root.querySelector<HTMLInputElement>('#player-name')!;
    expect(root.querySelector('label[for="player-name"]')?.textContent).toBe('Your name (optional)');
    field.value = '  Ana ';
    tapJoin();
    expect(FakeSocket.last.frames()[0]?.data).toEqual({ playerToken: 'player-token-0123456789', appVersion: '0.1.0', name: 'Ana' });
    server('welcome', { slot: 2, label: 'P2', color: 'blue', name: 'Ana', phase: 'attract', game: LAYOUT_GAME });
    expect(root.querySelector('.label')?.textContent).toBe('P2');
    expect(root.querySelector('.player-name')?.textContent).toBe('Ana');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('Ana');
  });

  it('shows only the slot label without a name', () => {
    show('K7M2Q');
    root.querySelector<HTMLInputElement>('#player-name')!.value = '   ';
    join();
    expect(FakeSocket.last.frames()[0]?.data).not.toHaveProperty('name');
    expect(root.querySelector('.player-name')).toBeNull();
  });

  it('shows the player, locks the orientation, and renders the layout', () => {
    show('K7M2Q');
    join();
    expect(root.querySelector('.label')?.textContent).toBe('P2');
    expect(root.querySelector('.phase')?.textContent).toBe('Waiting for the host');
    expect(device.lockOrientation).toHaveBeenCalledWith('landscape');
    expect([...root.querySelectorAll('[data-control]')].map((el) => el.getAttribute('data-control'))).toEqual(['left', 'forward']);
  });

  it('sends input only while playing and vibrates when the round starts', () => {
    show('K7M2Q');
    join();
    const forward = root.querySelector('[data-control="forward"]')!;
    act(() => {
      forward.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, bubbles: true }));
    });
    vi.advanceTimersByTime(500);
    expect(FakeSocket.last.frames().filter((frame) => frame.type === 'input')).toEqual([]);
    expect(device.vibrate).toHaveBeenCalledWith(10);

    server('phase', { phase: 'playing', roundId: 1 });
    expect(device.vibrate).toHaveBeenCalledWith([60, 40, 60]);
    const inputs = FakeSocket.last.frames().filter((frame) => frame.type === 'input');
    expect(inputs[0]).toEqual({ v: 2, type: 'input', seq: 1, data: { axes: {}, buttons: { left: false, forward: true } } });
  });

  it('shows layout feedback as a status line and vibrates', () => {
    show('K7M2Q');
    join();
    expect(root.querySelector('.status')?.textContent ?? '').toBe('');
    server('feedback', { payload: { status: 'Park in A3' } });
    expect(root.querySelector('[role="status"]')?.textContent).toBe('Park in A3');
    server('feedback', { payload: { vibrate: [40] } });
    expect(device.vibrate).toHaveBeenCalledWith([40]);
    expect(root.querySelector('.status')?.textContent).toBe('Park in A3');
    server('feedback', { payload: { status: '' } });
    expect(root.querySelector('.status')?.textContent).toBe('');
  });

  it('keeps layout feedback that arrives right after the welcome', () => {
    // A phone that rejoins mid-round gets its spot as soon as the game sees
    // it, possibly before the pad has rendered.
    show('K7M2Q');
    tapJoin();
    act(() => {
      const message = (type: string, data: object) =>
        FakeSocket.last.onmessage?.({ data: JSON.stringify({ v: 2, type, data }) });
      message('welcome', { slot: 2, label: 'P2', color: 'blue', phase: 'playing', game: LAYOUT_GAME });
      message('feedback', { payload: { status: 'Park in B5' } });
    });
    expect(root.querySelector('.status')?.textContent).toBe('Park in B5');
  });

  it('keeps the status line across a rejoin to the same game', () => {
    show('K7M2Q');
    join();
    server('feedback', { payload: { status: 'Park in A3' } });
    server('welcome', { slot: 2, label: 'P2', color: 'blue', phase: 'playing', game: LAYOUT_GAME });
    expect(root.querySelector('.status')?.textContent).toBe('Park in A3');
  });

  it('ignores invalid layout feedback fields', () => {
    show('K7M2Q');
    join();
    server('feedback', { payload: { status: 42, vibrate: 'long' } });
    expect(root.querySelector('.status')?.textContent).toBe('');
    expect(device.vibrate).not.toHaveBeenCalledWith('long');
  });

  it('clears the status line when the game changes', () => {
    show('K7M2Q');
    join();
    server('feedback', { payload: { status: 'Parked! +900' } });
    server('game_changed', { game: { ...LAYOUT_GAME, version: '1.0.1' } });
    expect(root.querySelector('.status')?.textContent).toBe('');
  });

  it('swaps to a custom controller on game_changed and back without a reload', async () => {
    show('K7M2Q');
    join();
    server('game_changed', { game: CUSTOM_GAME });
    // Let the lazy controller chunk resolve without running the ping timers.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(root.textContent).toContain('custom pad');
    expect(device.unlockOrientation).toHaveBeenCalled();
    expect(mounted).toMatchObject({ slot: 2, label: 'P2', color: 'blue', phase: 'attract' });
    const phases: string[] = [];
    mounted!.on('phase', (phase) => {
      phases.push(phase);
    });
    server('phase', { phase: 'playing', roundId: 1 });
    expect(phases).toEqual(['playing']);
    const sent = FakeSocket.last.frames().filter((frame) => frame.type === 'input').length;
    act(() => mounted!.sendInput({ axes: { tilt: 0.5 }, buttons: {} }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40);
    });
    expect(FakeSocket.last.frames().filter((frame) => frame.type === 'input').at(-1)?.data).toEqual({
      axes: { tilt: 0.5 },
      buttons: {},
    });
    expect(FakeSocket.last.frames().filter((frame) => frame.type === 'input').length).toBeGreaterThan(sent);

    server('game_changed', { game: LAYOUT_GAME });
    expect(unmounts).toBe(1);
    expect(root.querySelector('[data-control="forward"]')).not.toBeNull();
  });

  it('shows the new slot of a moved player and mounts the custom pad again with it (D-72)', async () => {
    show('K7M2Q');
    join();
    const settle = () =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
    server('welcome', { slot: 1, label: 'P1', color: 'red', phase: 'ready', game: CUSTOM_GAME });
    await settle();
    expect(root.querySelector('.label')?.textContent).toBe('P1');
    expect(mounted).toMatchObject({ slot: 1, color: 'red' });
    const before = unmounts;
    server('welcome', { slot: 2, label: 'P2', color: 'blue', phase: 'ready', game: CUSTOM_GAME });
    await settle();
    expect(unmounts).toBe(before + 1);
    expect(mounted).toMatchObject({ slot: 2, label: 'P2', color: 'blue' });
  });

  it('holds the phone the way a custom controller asks for (D-69)', () => {
    show('K7M2Q');
    join();
    device.lockOrientation.mockClear();
    server('game_changed', { game: { ...CUSTOM_GAME, controller: { ...CUSTOM_GAME.controller, orientation: 'landscape' } } });
    expect(device.lockOrientation).toHaveBeenCalledWith('landscape');
    expect(device.unlockOrientation).not.toHaveBeenCalled();
    expect(root.querySelector('.rotate-hint')?.textContent).toBe('Turn your phone to landscape');
  });

  it('shows a notice when a custom controller is missing', async () => {
    show('K7M2Q');
    join();
    server('game_changed', { game: { ...CUSTOM_GAME, id: 'unknown-game' } });
    // Let the lazy controller chunk resolve without running the ping timers.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(root.textContent).toContain('controller is unavailable');
  });

  it('ends with a clear message when kicked', () => {
    show('K7M2Q');
    join();
    server('error', { code: 'kicked', message: 'Removed by the host.' });
    act(() => FakeSocket.last.onclose?.({ code: 4000, reason: 'kicked' }));
    expect(root.textContent).toContain('The host removed you from the room.');
    expect(device.vibrate).toHaveBeenCalledWith([200, 100, 200]);
  });

  it('says when the room is full while it keeps retrying', () => {
    show('K7M2Q');
    tapJoin();
    server('error', { code: 'room_full', message: 'No free player slot.' });
    act(() => FakeSocket.last.onclose?.({ code: 4000, reason: 'room_full' }));
    expect(root.textContent).toContain('The room is full');
  });

  it('does not blame another tab when the token is still in use', () => {
    // After a ping timeout the room may still hold the old socket.
    show('K7M2Q');
    tapJoin();
    server('error', { code: 'token_in_use', message: 'This player is already connected.' });
    act(() => FakeSocket.last.onclose?.({ code: 4000, reason: 'token_in_use' }));
    expect(root.textContent).toContain('still connected');
    expect(root.textContent).not.toContain('another tab');
  });
});
