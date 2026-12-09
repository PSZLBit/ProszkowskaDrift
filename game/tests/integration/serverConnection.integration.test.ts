/**
 * Integration test against the real Go server and the fake controller tool.
 *
 * Skipped unless PD_SERVER_INTEGRATION=1 is set, because it builds and runs Go
 * binaries and binds a local port. Run from the repository root:
 *
 *   $env:PD_SERVER_INTEGRATION = "1"; npm --prefix game test
 *
 * Requires Go on PATH. The server is built from server/cmd/server and the fake
 * controllers from server/cmd/fakecontroller.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
// execFileSync is used for the one-off `go build` calls below.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ServerConnection, type HostCommand, type SocketLike } from '../../src/net/serverConnection';

const enabled = process.env['PD_SERVER_INTEGRATION'] === '1';
const serverDir = fileURLToPath(new URL('../../../server', import.meta.url));
const port = 18_089;
const token = 'integration-token';
const baseUrl = `http://127.0.0.1:${port}`;

let serverProcess: ChildProcess | undefined;
let controllerProcess: ChildProcess | undefined;
let connection: ServerConnection | undefined;
let ticker: ReturnType<typeof setInterval> | undefined;

async function waitFor(condition: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) throw new Error('server did not become healthy');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe.skipIf(!enabled)('ServerConnection against the Go server', () => {
  // Observed state, updated by the connection's events.
  const hostCommands: { command: HostCommand; slot: number; roundId: number }[] = [];
  const joined = new Set<number>();
  const left: number[] = [];
  let configSeen = false;
  let fatal: string | null = null;

  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pd-integration-'));
    const serverBin = join(dir, 'server.exe');
    const controllerBin = join(dir, 'fakecontroller.exe');
    execFileSync('go', ['build', '-o', serverBin, './cmd/server'], { cwd: serverDir, stdio: 'inherit' });
    execFileSync('go', ['build', '-o', controllerBin, './cmd/fakecontroller'], { cwd: serverDir, stdio: 'inherit' });

    serverProcess = spawn(serverBin, ['-addr', `127.0.0.1:${port}`, '-game-token', token, '-log-level', 'warn'], {
      stdio: 'ignore',
    });
    await waitForHealth();

    controllerProcess = spawn(
      controllerBin,
      ['-server', `ws://127.0.0.1:${port}/ws/controller`, '-clients', '4', '-duration', '60s'],
      { stdio: 'ignore' },
    );

    connection = new ServerConnection({
      serverUrl: `ws://127.0.0.1:${port}/ws/game`,
      gameToken: token,
      createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
      now: () => performance.now(),
    });
    connection.on('config', () => {
      configSeen = true;
    });
    connection.on('fatalError', (e) => {
      fatal = `${e.code}: ${e.message}`;
    });
    connection.on('hostCommand', (e) => hostCommands.push(e));
    connection.on('slotJoined', (e) => joined.add(e.slot));
    connection.on('slotLeft', (e) => left.push(e.slot));
    connection.start();
    ticker = setInterval(() => connection?.tick(0.05), 50);
  }, 180_000);

  afterAll(() => {
    if (ticker !== undefined) clearInterval(ticker);
    connection?.close();
    controllerProcess?.kill();
    serverProcess?.kill();
  });

  it('completes the handshake and receives config', async () => {
    await waitFor(() => configSeen || fatal !== null, 15_000, 'config');
    expect(fatal).toBeNull();
    expect(connection?.isConnected()).toBe(true);
  });

  it('sees all four controllers join', async () => {
    await waitFor(() => joined.size === 4, 20_000, 'four players joined');
    expect([...joined].sort()).toEqual([1, 2, 3, 4]);
  });

  it('starts a round with a server roundId and moves to playing', async () => {
    const conn = connection;
    if (conn === undefined) throw new Error('no connection');
    conn.sendHostRequest('start');
    await waitFor(() => hostCommands.some((c) => c.command === 'start' && c.roundId > 0), 15_000, 'start');
    expect(conn.phase()).toBe('playing');
    expect(conn.roundId()).toBeGreaterThan(0);
  });

  it('receives input for the playing slots', async () => {
    const conn = connection;
    if (conn === undefined) throw new Error('no connection');
    await waitFor(
      () => [1, 2, 3, 4].some((slot) => conn.getInput(slot).throttle !== 0 || conn.getInput(slot).steer !== 0),
      10_000,
      'non-neutral input',
    );
  });

  it('pauses and resumes', async () => {
    const conn = connection;
    if (conn === undefined) throw new Error('no connection');
    conn.sendHostRequest('pause');
    await waitFor(() => hostCommands.some((c) => c.command === 'pause'), 10_000, 'pause');
    expect(conn.phase()).toBe('paused');
    conn.sendHostRequest('resume');
    await waitFor(() => hostCommands.some((c) => c.command === 'resume'), 10_000, 'resume');
    expect(conn.phase()).toBe('playing');
  });

  it('resets and kicks one slot', async () => {
    const conn = connection;
    if (conn === undefined) throw new Error('no connection');
    conn.sendHostRequest('reset');
    await waitFor(() => hostCommands.some((c) => c.command === 'reset'), 10_000, 'reset');
    expect(conn.phase()).toBe('ready');

    conn.sendHostRequest('kick', 3);
    await waitFor(() => hostCommands.some((c) => c.command === 'kick' && c.slot === 3), 10_000, 'kick slot 3');
    expect(conn.getInput(3)).toEqual({ steer: 0, throttle: 0 });
    expect(fatal).toBeNull();
  });
});
