import { describe, expect, it } from 'vitest';
import { ServerConnection, type HostCommand } from '../src/net/serverConnection';
import { FakeSocket } from './helpers/fakeSocket';

interface Harness {
  conn: ServerConnection;
  sockets: FakeSocket[];
  /** Advances the fake clock and ticks the connection with the same delta. */
  step(ms: number): void;
  now(): number;
}

function harness(options: { token?: string; devAutoStart?: boolean; timeLeftMs?: () => number } = {}): Harness {
  let clock = 0;
  const sockets: FakeSocket[] = [];
  const conn = new ServerConnection({
    serverUrl: 'ws://test.local/ws/game',
    gameToken: options.token ?? 'tok',
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    now: () => clock,
    devAutoStart: options.devAutoStart ?? false,
    timeLeftMs: options.timeLeftMs,
  });
  return {
    conn,
    sockets,
    step(ms) {
      clock += ms;
      conn.tick(ms / 1000);
    },
    now: () => clock,
  };
}

/** Opens the first socket and completes the handshake through game_ready. */
function handshake(h: Harness): FakeSocket {
  h.conn.start();
  const socket = h.sockets[0];
  if (socket === undefined) throw new Error('no socket');
  socket.open();
  socket.receive({ v: 1, type: 'game_hello', data: { token: 'tok', protocolVersion: 1 } });
  socket.receive({
    v: 1,
    type: 'config',
    data: { roundDurationMs: 180_000, tasksPerPlayer: 1, maxPlayers: 4 },
  });
  return socket;
}

function sentOfType(socket: FakeSocket, type: string) {
  return socket.messages().filter((m) => m.type === type);
}

describe('ServerConnection connect and URL', () => {
  it('appends the URL-encoded token with ? or &', () => {
    const plain = harness({ token: 'a/b c' });
    plain.conn.start();
    expect(plain.sockets[0]?.url).toBe('ws://test.local/ws/game?token=a%2Fb%20c');

    let clock = 0;
    const sockets: FakeSocket[] = [];
    const withQuery = new ServerConnection({
      serverUrl: 'ws://test.local/ws/game?x=1',
      gameToken: 't',
      createSocket: (url) => {
        const s = new FakeSocket(url);
        sockets.push(s);
        return s;
      },
      now: () => clock,
    });
    withQuery.start();
    expect(sockets[0]?.url).toBe('ws://test.local/ws/game?x=1&token=t');
  });

  it('refuses to start without a token and never opens a socket', () => {
    const h = harness({ token: '   ' });
    const fatal: { code: string }[] = [];
    h.conn.on('fatalError', (e) => fatal.push(e));
    h.conn.start();
    expect(h.sockets).toHaveLength(0);
    expect(fatal).toEqual([{ code: 'missing_token', message: expect.any(String) }]);
  });
});

describe('ServerConnection handshake', () => {
  it('sends game_ready only after both game_hello and config', () => {
    const h = harness();
    h.conn.start();
    const socket = h.sockets[0];
    if (socket === undefined) throw new Error('no socket');
    socket.open();
    expect(sentOfType(socket, 'game_ready')).toHaveLength(0);
    socket.receive({ v: 1, type: 'game_hello', data: { protocolVersion: 1 } });
    expect(sentOfType(socket, 'game_ready')).toHaveLength(0);
    socket.receive({ v: 1, type: 'config', data: { roundDurationMs: 180_000, tasksPerPlayer: 1, maxPlayers: 4 } });
    const ready = sentOfType(socket, 'game_ready');
    expect(ready).toHaveLength(1);
    expect(ready[0]?.data).toEqual({ gameVersion: '0.1.0', mapVersion: 'proszkowska-mfd-1' });
  });

  it('a mismatched game_hello is fatal and closes with protocol_mismatch', () => {
    const h = harness();
    const fatal: string[] = [];
    h.conn.on('fatalError', (e) => fatal.push(e.code));
    h.conn.start();
    const socket = h.sockets[0];
    if (socket === undefined) throw new Error('no socket');
    socket.open();
    socket.receive({ v: 1, type: 'game_hello', data: { protocolVersion: 2 } });
    expect(fatal).toEqual(['protocol_mismatch']);
    expect(socket.closed).toEqual({ code: 1008, reason: 'protocol_mismatch' });
  });

  it('an invalid config is fatal with invalid_config', () => {
    const h = harness();
    const fatal: string[] = [];
    h.conn.on('fatalError', (e) => fatal.push(e.code));
    h.conn.start();
    const socket = h.sockets[0];
    if (socket === undefined) throw new Error('no socket');
    socket.open();
    socket.receive({ v: 1, type: 'game_hello', data: { protocolVersion: 1 } });
    socket.receive({ v: 1, type: 'config', data: { roundDurationMs: 0, tasksPerPlayer: 1, maxPlayers: 4 } });
    expect(fatal).toEqual(['invalid_config']);
  });

  it('a fatal server close reason stops reconnecting', () => {
    const h = harness();
    const fatal: string[] = [];
    h.conn.on('fatalError', (e) => fatal.push(e.code));
    const socket = handshake(h);
    socket.serverClose(1008, 'kicked');
    expect(fatal).toEqual(['kicked']);
    h.step(60_000);
    expect(h.sockets).toHaveLength(1);
  });

  it('a fatal error frame from the server stops the game; a warning does not', () => {
    const h = harness();
    const fatal: string[] = [];
    h.conn.on('fatalError', (e) => fatal.push(e.code));
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'error', data: { code: 'game_unavailable', message: 'busy' } });
    expect(fatal).toEqual([]);
    socket.receive({ v: 1, type: 'error', data: { code: 'auth_failed', message: 'bad token' } });
    expect(fatal).toEqual(['auth_failed']);
  });
});

describe('ServerConnection reconnect and timeouts', () => {
  it('reconnects after a closed connection, with exponential backoff while retries fail', () => {
    const h = harness();
    const socket = handshake(h);
    socket.serverClose(1006, '');
    h.step(999);
    expect(h.sockets).toHaveLength(1);
    h.step(1);
    expect(h.sockets).toHaveLength(2);

    // The second connection never opens; each failed attempt doubles the delay.
    h.sockets[1]?.serverClose(1006, '');
    h.step(1999);
    expect(h.sockets).toHaveLength(2);
    h.step(1);
    expect(h.sockets).toHaveLength(3);
  });

  it('a connection that stays CONNECTING past 5 s is retried', () => {
    const h = harness();
    h.conn.start();
    h.step(4_999);
    expect(h.sockets).toHaveLength(1);
    h.step(1);
    // Timed out at 5 s, reconnect scheduled after the 1 s base delay.
    h.step(1_000);
    expect(h.sockets).toHaveLength(2);
  });

  it('a successful game_ready resets the backoff', () => {
    const h = harness();
    const first = handshake(h);
    first.serverClose(1006, '');
    h.step(1_000);
    const second = h.sockets[1];
    if (second === undefined) throw new Error('no second socket');
    second.open();
    second.receive({ v: 1, type: 'game_hello', data: { protocolVersion: 1 } });
    second.receive({ v: 1, type: 'config', data: { roundDurationMs: 180_000, tasksPerPlayer: 1, maxPlayers: 4 } });
    second.serverClose(1006, '');
    // Backoff was reset, so the next delay is the 1 s base again.
    h.step(1_000);
    expect(h.sockets).toHaveLength(3);
  });
});

describe('ServerConnection heartbeat and phase', () => {
  it('sends a heartbeat every second once game_ready has been sent', () => {
    const h = harness();
    const socket = handshake(h);
    h.step(999);
    expect(sentOfType(socket, 'heartbeat')).toHaveLength(0);
    h.step(1);
    expect(sentOfType(socket, 'heartbeat')).toHaveLength(1);
    h.step(2_000);
    expect(sentOfType(socket, 'heartbeat')).toHaveLength(3);
  });

  it('reports the playing phase with the time left alongside each heartbeat', () => {
    let left = 180_000;
    const h = harness({ timeLeftMs: () => left });
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'host_command', data: { command: 'start', roundId: 7 } });
    left = 179_000;
    h.step(1_000);
    const phases = sentOfType(socket, 'phase');
    expect(phases).toHaveLength(1);
    expect(phases[0]?.data).toEqual({ phase: 'playing', timeLeftMs: 179_000, roundId: 7 });
  });
});

describe('ServerConnection phase gating, host_denied, and handshake timeout', () => {
  it('stops reporting playing once the game says the round is not playing', () => {
    let playing = true;
    const sockets: FakeSocket[] = [];
    let clock = 0;
    const conn = new ServerConnection({
      serverUrl: 'ws://test.local/ws/game',
      gameToken: 'tok',
      createSocket: (url) => {
        const s = new FakeSocket(url);
        sockets.push(s);
        return s;
      },
      now: () => clock,
      timeLeftMs: () => 0,
      isRoundPlaying: () => playing,
    });
    conn.start();
    const socket = sockets[0] as FakeSocket;
    socket.open();
    socket.receive({ v: 1, type: 'game_hello', data: { protocolVersion: 1 } });
    socket.receive({ v: 1, type: 'config', data: { roundDurationMs: 180_000, tasksPerPlayer: 1, maxPlayers: 4 } });
    socket.receive({ v: 1, type: 'host_command', data: { command: 'start', roundId: 1 } });
    clock += 1_000;
    conn.tick(1);
    expect(sentOfType(socket, 'phase')).toHaveLength(1);
    playing = false;
    clock += 1_000;
    conn.tick(1);
    expect(sentOfType(socket, 'phase')).toHaveLength(1);
  });

  it('emits hostDenied for a host_denied message', () => {
    const h = harness();
    const socket = handshake(h);
    const seen: unknown[] = [];
    h.conn.on('hostDenied', (e) => seen.push(e));
    socket.receive({ v: 1, type: 'host_denied', data: { command: 'start', code: 'not_ready', message: 'No players' } });
    expect(seen).toEqual([{ command: 'start', code: 'not_ready', message: 'No players' }]);
  });

  it('reconnects when the handshake never completes', () => {
    const h = harness();
    h.conn.start();
    h.sockets[0]?.open();
    h.step(4_999);
    expect(h.sockets).toHaveLength(1);
    h.step(1);
    h.step(1_000);
    expect(h.sockets).toHaveLength(2);
  });
});

describe('ServerConnection input', () => {
  it('stores the latest input per slot and drops stale sequences', () => {
    const h = harness();
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'input', data: { slot: 1, seq: 1, steer: 0.5, throttle: 1 } });
    socket.receive({ v: 1, type: 'input', data: { slot: 2, seq: 1, steer: -0.5, throttle: -1 } });
    expect(h.conn.getInput(1)).toEqual({ steer: 0.5, throttle: 1 });
    expect(h.conn.getInput(2)).toEqual({ steer: -0.5, throttle: -1 });
    socket.receive({ v: 1, type: 'input', data: { slot: 1, seq: 1, steer: 0, throttle: 0 } });
    expect(h.conn.getInput(1)).toEqual({ steer: 0.5, throttle: 1 });
  });

  it('a slot with no input for 500 ms is neutral', () => {
    const h = harness();
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'input', data: { slot: 1, seq: 1, steer: 0.5, throttle: 1 } });
    h.step(499);
    expect(h.conn.getInput(1)).toEqual({ steer: 0.5, throttle: 1 });
    h.step(1);
    expect(h.conn.getInput(1)).toEqual({ steer: 0, throttle: 0 });
  });

  it('ignores input for slots outside 1-4', () => {
    const h = harness();
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'input', data: { slot: 5, seq: 1, steer: 1, throttle: 1 } });
    expect(h.conn.getInput(5)).toEqual({ steer: 0, throttle: 0 });
  });
});

describe('ServerConnection slot events', () => {
  it('player_joined emits, resets the slot sequence, and marks the slot active', () => {
    const h = harness();
    const socket = handshake(h);
    const joined: unknown[] = [];
    h.conn.on('slotJoined', (e) => joined.push(e));
    socket.receive({ v: 1, type: 'input', data: { slot: 2, seq: 9, steer: 0.5, throttle: 0.5 } });
    socket.receive({ v: 1, type: 'player_joined', data: { slot: 2, label: 'P2', color: 'blue' } });
    expect(joined).toEqual([{ slot: 2, label: 'P2', color: 'blue' }]);
    expect(h.conn.activeSlots()).toEqual([2]);
    // A reconnected controller starts again at seq 0.
    socket.receive({ v: 1, type: 'input', data: { slot: 2, seq: 0, steer: 0.25, throttle: 0 } });
    expect(h.conn.getInput(2)).toEqual({ steer: 0.25, throttle: 0 });
  });

  it('player_left emits, clears that slot, and keeps the others', () => {
    const h = harness();
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'player_joined', data: { slot: 1, label: 'P1', color: 'red' } });
    socket.receive({ v: 1, type: 'player_joined', data: { slot: 2, label: 'P2', color: 'blue' } });
    socket.receive({ v: 1, type: 'input', data: { slot: 1, seq: 1, steer: 0.5, throttle: 1 } });
    socket.receive({ v: 1, type: 'input', data: { slot: 2, seq: 1, steer: -0.5, throttle: 1 } });
    const left: unknown[] = [];
    h.conn.on('slotLeft', (e) => left.push(e));
    socket.receive({ v: 1, type: 'player_left', data: { slot: 2, reason: 'disconnect' } });
    expect(left).toEqual([{ slot: 2, reason: 'disconnect' }]);
    expect(h.conn.getInput(2)).toEqual({ steer: 0, throttle: 0 });
    expect(h.conn.getInput(1)).toEqual({ steer: 0.5, throttle: 1 });
    expect(h.conn.activeSlots()).toEqual([1]);
  });
});

describe('ServerConnection host commands', () => {
  function commands(h: Harness): { command: HostCommand; slot: number; roundId: number }[] {
    const seen: { command: HostCommand; slot: number; roundId: number }[] = [];
    h.conn.on('hostCommand', (e) => seen.push(e));
    return seen;
  }

  it('start without a valid roundId does not start the round', () => {
    const h = harness();
    const socket = handshake(h);
    const seen = commands(h);
    socket.receive({ v: 1, type: 'host_command', data: { command: 'start' } });
    expect(seen).toEqual([{ command: 'start', slot: 0, roundId: 0 }]);
    expect(h.conn.phase()).toBe('attract');
  });

  it('start with roundId sets the round, the phase, and clears input', () => {
    const h = harness();
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'input', data: { slot: 1, seq: 1, steer: 1, throttle: 1 } });
    const seen = commands(h);
    socket.receive({ v: 1, type: 'host_command', data: { command: 'start', roundId: 7 } });
    expect(seen).toEqual([{ command: 'start', slot: 0, roundId: 7 }]);
    expect(h.conn.phase()).toBe('playing');
    expect(h.conn.roundId()).toBe(7);
    expect(h.conn.getInput(1)).toEqual({ steer: 0, throttle: 0 });
  });

  it('pause, resume, reset, and end move the phase as the server says', () => {
    const h = harness();
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'host_command', data: { command: 'start', roundId: 3 } });
    socket.receive({ v: 1, type: 'host_command', data: { command: 'pause' } });
    expect(h.conn.phase()).toBe('paused');
    socket.receive({ v: 1, type: 'host_command', data: { command: 'resume' } });
    expect(h.conn.phase()).toBe('playing');
    socket.receive({ v: 1, type: 'host_command', data: { command: 'reset' } });
    expect(h.conn.phase()).toBe('ready');
    socket.receive({ v: 1, type: 'player_joined', data: { slot: 1, label: 'P1', color: 'red' } });
    socket.receive({ v: 1, type: 'host_command', data: { command: 'end' } });
    expect(h.conn.phase()).toBe('ended');
    expect(h.conn.activeSlots()).toEqual([]);
  });

  it('kick clears only the kicked slot and reports the command', () => {
    const h = harness();
    const socket = handshake(h);
    socket.receive({ v: 1, type: 'player_joined', data: { slot: 1, label: 'P1', color: 'red' } });
    socket.receive({ v: 1, type: 'player_joined', data: { slot: 3, label: 'P3', color: 'green' } });
    socket.receive({ v: 1, type: 'input', data: { slot: 3, seq: 1, steer: 1, throttle: 1 } });
    const seen = commands(h);
    socket.receive({ v: 1, type: 'host_command', data: { command: 'kick', slot: 3 } });
    expect(seen).toEqual([{ command: 'kick', slot: 3, roundId: 0 }]);
    expect(h.conn.getInput(3)).toEqual({ steer: 0, throttle: 0 });
    expect(h.conn.activeSlots()).toEqual([1]);
  });

  it('an unknown command is ignored', () => {
    const h = harness();
    const socket = handshake(h);
    const seen = commands(h);
    socket.receive({ v: 1, type: 'host_command', data: { command: 'explode' } });
    expect(seen).toEqual([]);
    expect(h.conn.phase()).toBe('attract');
  });
});

describe('ServerConnection host requests', () => {
  it('dev auto start asks for a start after game_ready and retries every 2 s', () => {
    const h = harness({ devAutoStart: true });
    const socket = handshake(h);
    h.step(1_000);
    expect(sentOfType(socket, 'host_request')).toEqual([
      { v: 1, type: 'host_request', data: { command: 'start' } },
    ]);
    h.step(1_999);
    expect(sentOfType(socket, 'host_request')).toHaveLength(1);
    h.step(1);
    expect(sentOfType(socket, 'host_request')).toHaveLength(2);
  });

  it('dev auto start stops once the server accepts a start', () => {
    const h = harness({ devAutoStart: true });
    const socket = handshake(h);
    h.step(1_000);
    socket.receive({ v: 1, type: 'host_command', data: { command: 'start', roundId: 1 } });
    h.step(10_000);
    expect(sentOfType(socket, 'host_request')).toHaveLength(1);
  });

  it('sendHostRequest adds a slot only when given', () => {
    const h = harness();
    const socket = handshake(h);
    h.conn.sendHostRequest('pause');
    h.conn.sendHostRequest('kick', 2);
    const requests = sentOfType(socket, 'host_request');
    expect(requests.map((r) => r.data)).toEqual([{ command: 'pause' }, { command: 'kick', slot: 2 }]);
  });
});
