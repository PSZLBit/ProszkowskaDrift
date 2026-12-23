import { HostConnection } from '@pd/sdk';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../../../games/proszkowska-drift/manifest.json';
import type { HostApi } from '../src/api';
import { App } from '../src/App';
import { buildCatalog } from '../src/catalog';
import type { Fullscreen } from '../src/fullscreen';
import { qrPath } from '../src/QrCode';
import { saveRoom } from '../src/roomStore';
import { createTestScreen } from '../src/screens/testScreen';

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  static get last(): FakeSocket {
    return FakeSocket.all.at(-1)!;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(type: string, data: object) {
    this.onmessage?.({ data: JSON.stringify({ v: 2, type, data }) });
  }
  serverClose(code: number, reason: string) {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
  frames() {
    return this.sent.filter((text) => text !== 'ping').map((text) => JSON.parse(text) as { type: string; data: Record<string, unknown> });
  }
}

const TOKEN = 'host-token-0123456789abcdef';
const GAMES = buildCatalog([{ manifest, loadScreen: undefined }]);
const ROOM_STATE = {
  code: 'K7M2Q',
  gameId: 'proszkowska-drift',
  phase: 'attract',
  roundId: 0,
  slots: [1, 2, 3, 4].map((slot) => ({
    slot,
    label: `P${slot}`,
    color: ['red', 'blue', 'green', 'yellow'][slot - 1]!,
    connected: slot === 1,
    reserved: slot <= 2,
  })),
};

let root: HTMLDivElement;
let api: { [K in keyof HostApi]: ReturnType<typeof vi.fn> };
const fullscreen: Fullscreen = { supported: true, isActive: () => false, toggle: vi.fn(), onChange: () => () => {} };

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount(games = GAMES): Promise<void> {
  await act(async () => {
    render(
      <App
        api={api as unknown as HostApi}
        games={games}
        origin="https://pd.example.com"
        storage={sessionStorage}
        createConnection={({ code, hostToken }) =>
          new HostConnection({ url: `wss://pd.example.com/ws/host/${code}`, hostToken, createSocket: (url) => new FakeSocket(url) })
        }
        createTestScreen={createTestScreen}
        fullscreen={fullscreen}
      />,
      root,
    );
  });
  await flush();
}

function button(text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((candidate) => candidate.textContent === text);
  if (!found) {
    throw new Error(`no button ${text} in ${root.innerHTML}`);
  }
  return found;
}

async function click(text: string): Promise<void> {
  await act(async () => button(text).click());
  await flush();
}

async function server(action: () => void): Promise<void> {
  await act(async () => action());
  await flush();
}

async function inRoom(games = GAMES): Promise<FakeSocket> {
  saveRoom(sessionStorage, { code: 'K7M2Q', hostToken: TOKEN });
  await mount(games);
  const socket = FakeSocket.last;
  await server(() => {
    socket.open();
    socket.receive('room_state', ROOM_STATE);
  });
  return socket;
}

beforeEach(() => {
  FakeSocket.all = [];
  sessionStorage.clear();
  root = document.createElement('div');
  document.body.append(root);
  api = {
    me: vi.fn(async () => ({ email: 'gm@example.com' })),
    logout: vi.fn(async () => {}),
    deleteAccount: vi.fn(async () => true),
    createRoom: vi.fn(async () => ({ ok: true, code: 'K7M2Q', hostToken: TOKEN })),
  };
});
afterEach(() => {
  render(null, root);
  root.remove();
});

describe('sign-in gate', () => {
  it('shows only the sign-in link when signed out', async () => {
    api.me.mockResolvedValue(undefined);
    await mount();
    const link = root.querySelector('a[href="/auth/github/start"]');
    expect(link?.getAttribute('href')).toBe('/auth/github/start');
    expect(link?.textContent).toBe('Sign in with GitHub');
    expect(root.querySelectorAll('button')).toHaveLength(0);
    expect(root.textContent).not.toContain('Create room');
    expect(FakeSocket.all).toHaveLength(0);
  });

  it('does not resume a stored room while signed out', async () => {
    api.me.mockResolvedValue(undefined);
    saveRoom(sessionStorage, { code: 'K7M2Q', hostToken: TOKEN });
    await mount();
    expect(FakeSocket.all).toHaveLength(0);
  });

  it('offers a retry when the server is unreachable', async () => {
    api.me.mockRejectedValueOnce(new Error('offline'));
    await mount();
    expect(root.textContent).toContain('not reachable');
    await click('Try again');
    expect(root.textContent).toContain('Create room');
  });
});

describe('account controls', () => {
  it('shows the e-mail and signs out', async () => {
    await mount();
    expect(root.querySelector('.email')?.textContent).toBe('gm@example.com');
    await click('Sign out');
    expect(api.logout).toHaveBeenCalled();
    expect(root.textContent).toContain('Sign in with GitHub');
  });

  it('deletes the account only after a confirmation', async () => {
    await mount();
    await click('Delete account…');
    expect(api.deleteAccount).not.toHaveBeenCalled();
    expect(root.textContent).toContain('cannot be undone');
    await click('Cancel');
    await click('Delete account…');
    await click('Delete account');
    expect(api.deleteAccount).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('Sign in with GitHub');
  });

});

describe('lobby', () => {
  it('creates a room for the picked game and resumes it', async () => {
    await mount();
    expect(root.textContent).toContain('Proszkowska Drift');
    await click('Create room');
    expect(api.createRoom).toHaveBeenCalledWith('proszkowska-drift');
    expect(JSON.parse(sessionStorage.getItem('pd.host.room')!)).toEqual({ code: 'K7M2Q', hostToken: TOKEN });
    expect(FakeSocket.last.url).toBe('wss://pd.example.com/ws/host/K7M2Q');
    await server(() => FakeSocket.last.open());
    expect(FakeSocket.last.frames()).toEqual([{ v: 2, type: 'resume', data: { hostToken: TOKEN } }]);
  });

  it('explains a rate limit', async () => {
    api.createRoom.mockResolvedValue({ ok: false, status: 429, error: 'rate_limited' });
    await mount();
    await click('Create room');
    expect(root.textContent).toContain('Too many rooms');
  });

  it('returns to the gate when the session expired', async () => {
    api.createRoom.mockResolvedValue({ ok: false, status: 401, error: 'auth_required' });
    await mount();
    await click('Create room');
    expect(root.textContent).toContain('Sign in with GitHub');
  });
});

describe('room view', () => {
  it('toggles fullscreen', async () => {
    await inRoom();
    await click('Fullscreen');
    expect(fullscreen.toggle).toHaveBeenCalled();
  });

  it('shows the lobby between rounds and the game screen during a round', async () => {
    const socket = await inRoom();
    expect(root.querySelector('.room')?.getAttribute('data-layout')).toBe('lobby');
    expect(root.querySelector('.phase')?.textContent).toBe('Waiting for players');
    await server(() => socket.receive('host_command', { command: 'start', roundId: 1 }));
    expect(root.querySelector('.room')?.getAttribute('data-layout')).toBe('round');
    // The game screen is the same element in both layouts, so the game is not remounted.
    expect(root.querySelectorAll('.test-screen')).toHaveLength(1);
  });

  it('signs out from the room without ending it', async () => {
    const socket = await inRoom();
    await click('Sign out');
    expect(api.logout).toHaveBeenCalled();
    expect(socket.frames().some((frame) => frame.data['command'] === 'end')).toBe(false);
    expect(root.textContent).toContain('Sign in with GitHub');
    expect(sessionStorage.getItem('pd.host.room')).toBeNull();
  });

  it('keeps screen load errors outside the game screen the lobby covers', async () => {
    const broken = buildCatalog([{ manifest, loadScreen: async () => Promise.reject(new Error('offline')) }]);
    await inRoom(broken);
    const notice = root.querySelector('.screen-notice');
    expect(notice?.textContent).toContain('did not load');
    expect(notice?.closest('.stage')).toBeNull();
  });

  it('keeps the seat label of an open seat for screen readers', async () => {
    await inRoom();
    const open = root.querySelector('.player[data-slot="3"] .player-label');
    expect(open?.textContent).toBe('P3');
    expect(open?.classList.contains('visually-hidden')).toBe(true);
    expect(root.querySelector('.player[data-slot="1"] .player-label')?.classList.contains('visually-hidden')).toBe(false);
  });

  it('shows the join QR code, the code, and the players', async () => {
    await inRoom();
    expect(root.querySelector('.code')?.textContent).toBe('K7M2Q');
    expect(root.querySelector('svg.qr')?.getAttribute('data-text')).toBe('https://pd.example.com/j/K7M2Q');
    const players = [...root.querySelectorAll('.player')].map((item) => item.querySelector('.player-status')?.textContent);
    expect(players).toEqual(['Connected', 'Disconnected', 'Open', 'Open']);
  });

  it('offers a kick for a reserved slot of a disconnected player after a reload', async () => {
    const socket = await inRoom();
    const second = root.querySelector('.player[data-slot="2"]')!;
    expect(second.classList.contains('away')).toBe(true);
    await act(async () => (second.querySelector('button') as HTMLButtonElement).click());
    expect(socket.frames().at(-1)).toEqual({ v: 2, type: 'host_command', data: { command: 'kick', slot: 2 } });
    expect(root.querySelector('.player[data-slot="3"] button')).toBeNull();
  });

  it('returns to the sign-in gate when the room stays unreachable and the session is gone', async () => {
    const socket = await inRoom();
    vi.useFakeTimers();
    try {
      api.me.mockResolvedValue(undefined);
      await act(async () => socket.serverClose(1006, ''));
      // Sockets that never open (the Worker answers the upgrade with 401) until the room counts as unreachable.
      for (let attempt = 0; attempt < 3; attempt++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
          FakeSocket.last.serverClose(1006, '');
        });
      }
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(api.me).toHaveBeenCalledTimes(2);
      expect(root.textContent).toContain('Sign in with GitHub');
      // The room is kept for this tab, so it resumes after signing in again.
      expect(JSON.parse(sessionStorage.getItem('pd.host.room')!)).toEqual({ code: 'K7M2Q', hostToken: TOKEN });
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets the host leave a room that stays unreachable', async () => {
    const socket = await inRoom();
    vi.useFakeTimers();
    try {
      api.me.mockRejectedValue(new Error('offline'));
      await act(async () => socket.serverClose(1006, ''));
      for (let attempt = 0; attempt < 3; attempt++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
          FakeSocket.last.serverClose(1006, '');
        });
      }
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(root.textContent).toContain('The room is not reachable.');
      await act(async () => button('Leave room').click());
      expect(root.textContent).toContain('Create room');
      expect(sessionStorage.getItem('pd.host.room')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows player names as plain text with the slot label (D-65)', async () => {
    const socket = await inRoom();
    await server(() => socket.receive('player_joined', { slot: 2, label: 'P2', color: 'blue', name: '<b>Ana</b>' }));
    const second = root.querySelector('.player[data-slot="2"]')!;
    expect(second.querySelector('.player-name')?.textContent).toBe('<b>Ana</b>');
    expect(second.querySelector('b')).toBeNull();
    expect(second.querySelector('.seat-label')?.textContent).toBe('P2');
    expect(second.querySelector('.player-label')?.classList.contains('visually-hidden')).toBe(true);
    expect(second.querySelector('button')?.getAttribute('aria-label')).toBe('Remove P2 (<b>Ana</b>)');
    expect(root.querySelector('.player[data-slot="1"] .player-name')).toBeNull();
  });

  it('follows joins and kicks a player', async () => {
    const socket = await inRoom();
    await server(() => socket.receive('player_joined', { slot: 2, label: 'P2', color: 'blue' }));
    const second = root.querySelector('.player[data-slot="2"]')!;
    expect(second.querySelector('.player-status')?.textContent).toBe('Connected');
    await act(async () => (second.querySelector('button') as HTMLButtonElement).click());
    expect(socket.frames().at(-1)).toEqual({ v: 2, type: 'host_command', data: { command: 'kick', slot: 2 } });
    await server(() => {
      socket.receive('player_left', { slot: 2, reason: 'kicked' });
      socket.receive('host_command', { command: 'kick', slot: 2 });
    });
    expect(second.querySelector('.player-status')?.textContent).toBe('Open');
    expect(second.querySelector('button')).toBeNull();
  });

  it('removes one player only, although the next one moves into the slot (D-72)', async () => {
    const socket = await inRoom();
    const kicks = () => socket.frames().filter((frame) => frame.data['command'] === 'kick').length;
    const remove = (detail: number) =>
      act(async () => {
        root.querySelector('.player[data-slot="1"] button')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
      });
    const seat = (slot: number, reserved: boolean) => ({ slot, label: `P${slot}`, color: ['red', 'blue'][slot - 1], connected: reserved, reserved });
    await server(() => {
      socket.receive('player_joined', { slot: 1, label: 'P1', color: 'red', name: 'Ana' });
      socket.receive('player_joined', { slot: 2, label: 'P2', color: 'blue', name: 'Bea' });
    });
    await remove(1);
    // A second click before the room answered.
    await remove(1);
    expect(kicks()).toBe(1);
    await server(() => {
      socket.receive('player_left', { slot: 1, reason: 'kicked' });
      socket.receive('host_command', { command: 'kick', slot: 1 });
      socket.receive('room_state', { ...ROOM_STATE, slots: [{ ...seat(1, true), name: 'Bea' }, seat(2, false)] });
    });
    expect(root.querySelector('.player[data-slot="1"] .player-name')?.textContent).toBe('Bea');
    // The second half of a double click that arrives after the answer.
    await remove(2);
    expect(kicks()).toBe(1);
    await remove(1);
    expect(kicks()).toBe(2);
  });

  it('clears an old refusal when the game changes', async () => {
    const socket = await inRoom();
    await server(() => socket.receive('host_denied', { command: 'select_game', code: 'invalid_phase', message: 'Remove players first.' }));
    expect(root.textContent).toContain('Remove players first.');
    await server(() => socket.receive('room_state', ROOM_STATE));
    expect(root.textContent).not.toContain('Remove players first.');
  });

  it('starts a round and the test screen reports the phase', async () => {
    const socket = await inRoom();
    expect(root.querySelector('.test-screen')?.textContent).toContain('has no screen module yet');
    await click('Start round');
    expect(socket.frames().at(-1)).toEqual({ v: 2, type: 'host_command', data: { command: 'start' } });
    await server(() => socket.receive('host_command', { command: 'start', roundId: 1 }));
    expect(socket.frames().at(-1)).toEqual({ v: 2, type: 'phase', data: { phase: 'playing', roundId: 1 } });
    expect(root.querySelector('.phase')?.textContent).toBe('Round 1 running');
    // During a round Start is shown only where the room accepts it (results).
    expect(root.textContent).not.toContain('Start round');
    expect(button('Pause').disabled).toBe(false);

    await server(() => socket.receive('input', { slot: 1, seq: 3, axes: {}, buttons: { forward: true, left: false } }));
    expect(root.querySelector('.test-inputs li[data-slot="1"] span')?.textContent).toBe('forward');
  });

  it('shows a denied command', async () => {
    const socket = await inRoom();
    await click('Start round');
    await server(() => socket.receive('host_denied', { command: 'start', code: 'no_players', message: 'Not enough players are connected.' }));
    expect(root.textContent).toContain('Not enough players are connected.');
  });

  it('asks before ending the room, then returns to the lobby', async () => {
    const socket = await inRoom();
    await click('End room…');
    expect(socket.frames().some((frame) => frame.data['command'] === 'end')).toBe(false);
    await click('End for everyone');
    expect(socket.frames().at(-1)).toEqual({ v: 2, type: 'host_command', data: { command: 'end' } });
    await server(() => socket.serverClose(1000, 'room_ended'));
    expect(root.textContent).toContain('The room has ended.');
    expect(root.textContent).toContain('Create room');
    expect(sessionStorage.getItem('pd.host.room')).toBeNull();
  });

  it('drops a stored room the server no longer knows', async () => {
    const socket = await inRoom();
    await server(() => {
      socket.receive('error', { code: 'room_not_found', message: 'gone' });
      socket.serverClose(4000, 'room_not_found');
    });
    expect(root.textContent).toContain('That room no longer exists.');
    expect(sessionStorage.getItem('pd.host.room')).toBeNull();
  });

  it('switches the game between rounds', async () => {
    const socket = await inRoom();
    const select = root.querySelector('.game-switch select') as HTMLSelectElement;
    expect(select.disabled).toBe(false);
    await act(async () => {
      select.value = 'proszkowska-drift';
      select.dispatchEvent(new Event('change'));
    });
    expect(socket.frames().at(-1)).toEqual({ v: 2, type: 'select_game', data: { gameId: 'proszkowska-drift' } });
  });
});

describe('qrPath', () => {
  it('draws a square code with dark modules', () => {
    const { size, path } = qrPath('https://pd.example.com/j/K7M2Q');
    expect(size).toBeGreaterThanOrEqual(21);
    expect(path).toMatch(/^M0 0h1v1h-1z/);
  });
});
