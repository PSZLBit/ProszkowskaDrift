import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostConnection, hostSocketUrl, type HostConnectionStatus } from '../src/hostConnection';
import { FakeSocket } from './fakeSocket';

const TOKEN = 'host-token-0123456789abcdef';

const ROOM_STATE = {
  code: 'K7M2Q',
  gameId: 'proszkowska-drift',
  phase: 'attract',
  roundId: 0,
  slots: [
    { slot: 1, label: 'P1', color: 'red', connected: true, reserved: true },
    { slot: 2, label: 'P2', color: 'blue', connected: false, reserved: false },
  ],
};

function connect(): { connection: HostConnection; statuses: HostConnectionStatus[] } {
  const statuses: HostConnectionStatus[] = [];
  const connection = new HostConnection({
    url: 'wss://pd.example.com/ws/host/K7M2Q',
    hostToken: TOKEN,
    createSocket: (url) => new FakeSocket(url),
    random: () => 0.5,
  });
  connection.on('status', (status) => statuses.push(status));
  connection.start();
  return { connection, statuses };
}

function last(): FakeSocket {
  return FakeSocket.created.at(-1)!;
}

function resumed(socket: FakeSocket): void {
  socket.open();
  socket.receive('room_state', ROOM_STATE);
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.created = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('hostSocketUrl', () => {
  it('maps the page origin to the host socket', () => {
    expect(hostSocketUrl('https://pd.example.com', 'K7M2Q')).toBe('wss://pd.example.com/ws/host/K7M2Q');
    expect(hostSocketUrl('http://localhost:8787', 'K7M2Q')).toBe('ws://localhost:8787/ws/host/K7M2Q');
  });
});

describe('HostConnection', () => {
  it('resumes on open and reports the room state', () => {
    const { connection, statuses } = connect();
    const states: unknown[] = [];
    connection.on('room_state', (state) => states.push(state));
    expect(statuses).toEqual([{ kind: 'connecting', attempt: 1, unreachable: false }]);

    last().open();
    expect(last().frames()).toEqual([{ v: 2, type: 'resume', data: { hostToken: TOKEN } }]);
    expect(connection.isConnected).toBe(false);
    last().receive('room_state', ROOM_STATE);
    expect(connection.isConnected).toBe(true);
    expect(statuses.at(-1)).toEqual({ kind: 'connected' });
    expect(states).toEqual([ROOM_STATE]);
  });

  it('reports connected once, even when later room states arrive', () => {
    const { statuses } = connect();
    resumed(last());
    last().receive('room_state', { ...ROOM_STATE, phase: 'ready' });
    expect(statuses.filter((status) => status.kind === 'connected')).toHaveLength(1);
  });

  it('forwards players, input, custom payloads, command echoes, and denials', () => {
    const { connection } = connect();
    const seen: Array<[string, unknown]> = [];
    for (const type of ['player_joined', 'player_left', 'input', 'custom', 'host_command', 'host_denied'] as const) {
      connection.on(type, (message) => seen.push([type, message]));
    }
    resumed(last());
    last().receive('player_joined', { slot: 2, label: 'P2', color: 'blue' });
    last().receive('input', { slot: 2, seq: 4, axes: {}, buttons: { forward: true } });
    last().receive('custom', { slot: 2, payload: { tilt: 1 } });
    last().receive('host_command', { command: 'start', roundId: 1 });
    last().receive('host_denied', { command: 'start', code: 'no_players', message: 'Nobody here.' });
    last().receive('player_left', { slot: 2, reason: 'kicked' });
    last().receiveRaw('not json');
    last().receive('mystery', {});
    expect(seen).toEqual([
      ['player_joined', { slot: 2, label: 'P2', color: 'blue' }],
      ['input', { slot: 2, seq: 4, axes: {}, buttons: { forward: true } }],
      ['custom', { slot: 2, payload: { tilt: 1 } }],
      ['host_command', { command: 'start', roundId: 1 }],
      ['host_denied', { command: 'start', code: 'no_players', message: 'Nobody here.' }],
      ['player_left', { slot: 2, reason: 'kicked' }],
    ]);
  });

  it('sends host messages only after the room state arrived', () => {
    const { connection } = connect();
    expect(connection.command('start')).toBe(false);
    last().open();
    expect(connection.command('start')).toBe(false);
    last().receive('room_state', ROOM_STATE);

    expect(connection.command('start')).toBe(true);
    expect(connection.command('kick', 2)).toBe(true);
    expect(connection.selectGame('proszkowska-drift')).toBe(true);
    expect(connection.phase({ phase: 'playing', roundId: 1, timeLeftMs: 180_000 })).toBe(true);
    expect(connection.toPlayer(1, { task: 2 })).toBe(true);
    expect(connection.broadcast({ banner: 'go' })).toBe(true);
    expect(last().frames().slice(1)).toEqual([
      { v: 2, type: 'host_command', data: { command: 'start' } },
      { v: 2, type: 'host_command', data: { command: 'kick', slot: 2 } },
      { v: 2, type: 'select_game', data: { gameId: 'proszkowska-drift' } },
      { v: 2, type: 'phase', data: { phase: 'playing', roundId: 1, timeLeftMs: 180_000 } },
      { v: 2, type: 'to_player', data: { slot: 1, payload: { task: 2 } } },
      { v: 2, type: 'broadcast', data: { payload: { banner: 'go' } } },
    ]);
  });

  it('reconnects with backoff, resumes again, and resets the backoff after a room state', () => {
    const { statuses } = connect();
    resumed(last());
    last().serverClose();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.created).toHaveLength(2);
    expect(statuses.at(-1)).toEqual({ kind: 'connecting', attempt: 1, unreachable: false });
    last().serverClose();
    vi.advanceTimersByTime(999);
    expect(FakeSocket.created).toHaveLength(2);
    vi.advanceTimersByTime(1);
    resumed(last());
    expect(last().frames()[0]).toEqual({ v: 2, type: 'resume', data: { hostToken: TOKEN } });
    last().serverClose();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.created).toHaveLength(4);
  });

  it('retries token_in_use while another host page holds the room', () => {
    connect();
    last().open();
    last().receive('error', { code: 'token_in_use', message: 'Another host page is connected.' });
    last().serverClose(4000, 'token_in_use');
    vi.advanceTimersByTime(500);
    expect(FakeSocket.created).toHaveLength(2);
  });

  it.each(['auth_failed', 'room_not_found', 'protocol_mismatch'])('stops on the fatal error %s', (code) => {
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
    const { connection, statuses } = connect();
    resumed(last());
    last().serverClose(1000, 'room_ended');
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    expect(statuses.at(-1)).toEqual({ kind: 'stopped', reason: 'room_ended' });
    expect(connection.isConnected).toBe(false);
  });

  it('pings every 25 s and reconnects when no pong arrives within 10 s', () => {
    connect();
    resumed(last());
    vi.advanceTimersByTime(25_000);
    expect(last().sent.at(-1)).toBe('ping');
    vi.advanceTimersByTime(10_000);
    expect(last().closedWith).toBeDefined();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.created).toHaveLength(2);
  });

  it('disposes without reconnecting', () => {
    const { connection } = connect();
    resumed(last());
    connection.dispose();
    expect(last().closedWith).toEqual({ code: 1000, reason: 'dispose' });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
  });
});
