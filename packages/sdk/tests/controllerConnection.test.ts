import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ControllerConnection, controllerSocketUrl, type ConnectionStatus } from '../src/controllerConnection';
import { FakeSocket, LAYOUT_GAME } from './fakeSocket';

const TOKEN = 'player-token-0123456789';

function connect(name?: string): { connection: ControllerConnection; statuses: ConnectionStatus[] } {
  const statuses: ConnectionStatus[] = [];
  const connection = new ControllerConnection({
    url: 'wss://pd.example.com/ws/play/K7M2Q',
    playerToken: TOKEN,
    appVersion: '0.1.0',
    createSocket: (url) => new FakeSocket(url),
    random: () => 0.5,
  });
  connection.on('status', (status) => statuses.push(status));
  connection.start(name);
  return { connection, statuses };
}

function last(): FakeSocket {
  return FakeSocket.created.at(-1)!;
}

function welcome(socket: FakeSocket): void {
  socket.receive('welcome', { slot: 1, label: 'P1', color: 'red', phase: 'attract', game: LAYOUT_GAME });
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.created = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('controllerSocketUrl', () => {
  it('maps the page origin to the controller socket', () => {
    expect(controllerSocketUrl('https://pd.example.com', 'K7M2Q')).toBe('wss://pd.example.com/ws/play/K7M2Q');
    expect(controllerSocketUrl('http://localhost:8787', 'K7M2Q')).toBe('ws://localhost:8787/ws/play/K7M2Q');
  });
});

describe('ControllerConnection', () => {
  it('joins on open and reports the welcome', () => {
    const { connection, statuses } = connect();
    const welcomes: unknown[] = [];
    connection.on('welcome', (message) => welcomes.push(message));
    expect(statuses).toEqual([{ kind: 'connecting', attempt: 1, unreachable: false }]);

    last().open();
    expect(last().frames()).toEqual([{ v: 2, type: 'join', data: { playerToken: TOKEN, appVersion: '0.1.0' } }]);
    welcome(last());
    expect(statuses.at(-1)).toEqual({ kind: 'joined' });
    expect(welcomes).toEqual([expect.objectContaining({ slot: 1, color: 'red', game: expect.objectContaining({ id: 'proszkowska-drift' }) })]);
  });

  it('sends the name with every join, also after a reconnect (D-65)', () => {
    connect('Ana');
    last().open();
    welcome(last());
    last().serverClose(1006, '');
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(2);
    last().open();
    for (const socket of FakeSocket.created) {
      expect(socket.frames()[0]).toEqual({ v: 2, type: 'join', data: { playerToken: TOKEN, appVersion: '0.1.0', name: 'Ana' } });
    }
  });

  it('forwards phase, game_changed, feedback, and non-fatal errors', () => {
    const { connection } = connect();
    const seen: string[] = [];
    for (const type of ['phase', 'game_changed', 'feedback', 'error'] as const) {
      connection.on(type, () => seen.push(type));
    }
    last().open();
    welcome(last());
    last().receive('phase', { phase: 'playing', roundId: 1 });
    last().receive('game_changed', { game: LAYOUT_GAME });
    last().receive('feedback', { payload: { task: 2 } });
    last().receive('error', { code: 'invalid_input', message: 'bad' });
    last().receiveRaw('not json');
    last().receive('mystery', {});
    expect(seen).toEqual(['phase', 'game_changed', 'feedback', 'error']);
  });

  it('numbers input from 1 on every connection', () => {
    const { connection } = connect();
    const values = { axes: {}, buttons: { forward: true } };
    expect(connection.sendInput(values)).toBe(false);
    last().open();
    welcome(last());
    connection.sendInput(values);
    connection.sendInput(values);
    expect(last().frames().slice(1).map((frame) => frame.seq)).toEqual([1, 2]);

    last().serverClose();
    vi.advanceTimersByTime(500);
    last().open();
    welcome(last());
    connection.sendInput(values);
    expect(last().frames().slice(1)).toEqual([{ v: 2, type: 'input', seq: 1, data: values }]);
  });

  it('reconnects with capped backoff and resets it after a welcome', () => {
    const { statuses } = connect();
    for (const delay of [500, 1000, 2000, 4000, 8000, 8000]) {
      last().serverClose();
      vi.advanceTimersByTime(delay - 1);
      const count = FakeSocket.created.length;
      vi.advanceTimersByTime(1);
      expect(FakeSocket.created.length).toBe(count + 1);
    }
    expect(statuses.at(-1)).toEqual({ kind: 'connecting', attempt: 7, unreachable: true });

    last().open();
    welcome(last());
    last().serverClose();
    vi.advanceTimersByTime(500);
    expect(statuses.at(-1)).toEqual({ kind: 'connecting', attempt: 1, unreachable: false });
  });

  it('marks the room unreachable after three sockets that never opened', () => {
    const { statuses } = connect();
    for (let i = 0; i < 3; i++) {
      last().serverClose();
      vi.advanceTimersByTime(10_000);
    }
    expect(statuses.at(-1)).toMatchObject({ unreachable: true });
  });

  it.each(['kicked', 'room_not_found', 'host_gone', 'auth_failed', 'protocol_mismatch'])('stops on the fatal error %s', (code) => {
    const { connection, statuses } = connect();
    const errors: unknown[] = [];
    connection.on('error', (error) => errors.push(error));
    last().open();
    last().receive('error', { code, message: 'no' });
    last().serverClose(4000, code);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    expect(statuses.at(-1)).toEqual({ kind: 'stopped', reason: code });
    expect(errors).toEqual([{ code, message: 'no' }]);
  });

  it('stops when the room ends', () => {
    const { statuses } = connect();
    last().open();
    welcome(last());
    last().serverClose(1000, 'room_ended');
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    expect(statuses.at(-1)).toEqual({ kind: 'stopped', reason: 'room_ended' });
  });

  it.each(['token_in_use', 'room_full'])('retries after %s', (code) => {
    connect();
    last().open();
    last().receive('error', { code, message: 'later' });
    last().serverClose(4000, code);
    vi.advanceTimersByTime(500);
    expect(FakeSocket.created).toHaveLength(2);
  });

  it('pings every 25 s and reconnects when no pong arrives within 10 s', () => {
    connect();
    last().open();
    welcome(last());
    vi.advanceTimersByTime(25_000);
    expect(last().sent.at(-1)).toBe('ping');
    last().receiveRaw('pong');
    vi.advanceTimersByTime(25_000);
    expect(last().sent.filter((text) => text === 'ping')).toHaveLength(2);
    vi.advanceTimersByTime(10_000);
    expect(last().closedWith).toBeDefined();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.created).toHaveLength(2);
  });

  it('leaves cleanly and stops reconnecting', () => {
    const { connection, statuses } = connect();
    last().open();
    welcome(last());
    connection.leave();
    expect(last().frames().at(-1)).toEqual({ v: 2, type: 'leave', data: {} });
    expect(last().closedWith).toEqual({ code: 1000, reason: 'leave' });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    expect(statuses.at(-1)).toEqual({ kind: 'stopped', reason: 'left' });
  });

  it('sends custom payloads after joining', () => {
    const { connection } = connect();
    last().open();
    welcome(last());
    expect(connection.sendCustom({ tilt: 3 })).toBe(true);
    expect(last().frames().at(-1)).toEqual({ v: 2, type: 'custom', data: { payload: { tilt: 3 } } });
  });
});
