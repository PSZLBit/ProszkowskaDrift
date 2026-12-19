/**
 * A stand-in host for manual phone checks over LAN HTTPS (D-60, D-61). The host
 * page at `/` needs GitHub sign-in, and the development OAuth app only calls
 * back to `http://localhost:8787`, so phone checks on `--local-protocol https`
 * use this script instead.
 * Development only, against `wrangler dev` and its local D1 (D-60):
 *
 *   npx -w @pd/worker wrangler dev --ip 0.0.0.0 --local-protocol https
 *   node apps/worker/scripts/dev-host.ts [--origin https://localhost:8787] [--game proszkowska-drift]
 *
 * It signs in as a local dev account, creates a room, resumes it as the host,
 * prints the join links, logs players and input, and reads commands from stdin.
 */
import { createHash, randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { devSessionSql } from './adminSql.ts';
import { d1Execute } from './wrangler.ts';

const { values } = parseArgs({
  options: {
    origin: { type: 'string', default: 'https://localhost:8787' },
    game: { type: 'string', default: 'proszkowska-drift' },
  },
});
const origin = new URL(values.origin).origin;
const { hostname, port, protocol } = new URL(origin);
if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
  console.error('The dev host only talks to a local wrangler dev (localhost).');
  process.exit(1);
}
if (protocol === 'https:') {
  // wrangler dev --local-protocol https uses a self-signed certificate; trust it for this local script only.
  process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0';
}

const sessionId = randomBytes(32).toString('base64url');
const now = Date.now();
d1Execute(devSessionSql(createHash('sha256').update(sessionId).digest('hex'), now, now + 86_400_000), true);
const headers = { Cookie: `__Host-pd_session=${sessionId}`, Origin: origin };

const created = await fetch(`${origin}/api/rooms`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ gameId: values.game }),
});
if (created.status !== 201) {
  console.error(`Room creation failed: ${created.status} ${await created.text()}`);
  process.exit(1);
}
const { code, hostToken } = (await created.json()) as { code: string; hostToken: string };

const lanAddresses = Object.values(networkInterfaces())
  .flat()
  .filter((address) => address && address.family === 'IPv4' && !address.internal)
  .map((address) => address!.address);
console.log(`\nRoom ${code} (${values.game}). Join links:`);
for (const host of ['localhost', ...lanAddresses]) {
  console.log(`  ${protocol}//${host}:${port}/j/${code}`);
}
console.log('\nCommands: start, pause, resume, reset, end, kick <slot>, game <id>, quit\n');

const socketUrl = `${protocol === 'https:' ? 'wss' : 'ws'}://${hostname}:${port}/ws/host/${code}`;
// Node's WebSocket (undici) accepts headers, which the host socket needs for the session.
const socket = new WebSocket(socketUrl, { headers } as unknown as string[]);
let roundId = 0;
const lastInput = new Map<number, string>();
const send = (type: string, data: object) => socket.send(JSON.stringify({ v: 2, type, data }));

socket.addEventListener('open', () => send('resume', { hostToken }));
socket.addEventListener('close', (event) => {
  console.log(`Host socket closed: ${event.code} ${event.reason}`);
  process.exit(0);
});
socket.addEventListener('message', (event) => {
  if (event.data === 'pong') {
    return;
  }
  const { type, data } = JSON.parse(String(event.data)) as { type: string; data: Record<string, unknown> };
  if (type === 'input') {
    const slot = Number(data['slot']);
    const text = JSON.stringify({ axes: data['axes'], buttons: data['buttons'] });
    if (lastInput.get(slot) !== text) {
      lastInput.set(slot, text);
      console.log(`input  P${slot} #${data['seq']} ${text}`);
    }
    return;
  }
  if (type === 'host_command') {
    // The game reports phases; this stand-in reports the obvious one for each accepted command.
    const phase = { start: 'playing', pause: 'paused', resume: 'playing', reset: 'ready' }[String(data['command'])];
    if (typeof data['roundId'] === 'number') {
      roundId = data['roundId'];
    }
    if (phase) {
      send('phase', { phase, roundId });
    }
  }
  console.log(`${type.padEnd(14)} ${JSON.stringify(data)}`);
});
setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('ping'), 25_000).unref();

createInterface({ input: process.stdin }).on('line', (line) => {
  const [command = '', argument] = line.trim().split(/\s+/);
  if (command === 'quit') {
    socket.close(1000, 'quit');
  } else if (command === 'kick') {
    send('host_command', { command: 'kick', slot: Number(argument) });
  } else if (command === 'game' && argument) {
    send('select_game', { gameId: argument });
  } else if (['start', 'pause', 'resume', 'reset', 'end'].includes(command)) {
    send('host_command', { command });
  } else if (command) {
    console.log('Unknown command.');
  }
});
