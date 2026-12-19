import { SELF, env } from 'cloudflare:test';
import { expect } from 'vitest';
import { sha256Hex } from '../src/crypto';
import { SESSION_COOKIE } from '../src/session';

export const ORIGIN = 'https://pd.example.com';

let counter = 0;

/** Seeds a gamemaster account and a session; returns the Cookie header value. */
export async function seedSession(options: { expiresAt?: number } = {}): Promise<{ cookie: string; accountId: string }> {
  counter += 1;
  const accountId = `account-${counter}-${crypto.randomUUID()}`;
  const sessionId = crypto.randomUUID();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO accounts (id, provider, provider_user_id, email, created_at) VALUES (?1, ?2, ?3, ?4, ?5)',
    ).bind(accountId, 'github', accountId, `${accountId}@example.com`, now),
    env.DB.prepare('INSERT INTO sessions (id_hash, account_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)').bind(
      await sha256Hex(sessionId),
      accountId,
      now,
      options.expiresAt ?? now + 60 * 60_000,
    ),
  ]);
  return { cookie: `${SESSION_COOKIE}=${sessionId}`, accountId };
}

/** Creates a room through the API as a signed-in gamemaster. */
export async function createRoomViaApi(cookie: string, gameId = 'proszkowska-drift'): Promise<{ code: string; hostToken: string }> {
  const response = await SELF.fetch(`${ORIGIN}/api/rooms`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameId }),
  });
  if (response.status !== 201) {
    throw new Error(`room creation failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

/** A test WebSocket client that records parsed frames. */
export class Client {
  readonly messages: Array<{ type: string; data: Record<string, unknown> }> = [];
  closed: { code: number; reason: string } | undefined;
  private waiters: Array<() => void> = [];

  constructor(readonly ws: WebSocket) {
    ws.accept();
    ws.addEventListener('message', (event) => {
      if (typeof event.data === 'string') {
        if (event.data === 'pong') {
          this.messages.push({ type: 'pong', data: {} });
        } else {
          const frame = JSON.parse(event.data) as { type: string; data: Record<string, unknown> };
          this.messages.push({ type: frame.type, data: frame.data });
        }
      }
      this.notify();
    });
    ws.addEventListener('close', (event) => {
      this.closed = { code: event.code, reason: event.reason };
      this.notify();
    });
  }

  send(type: string, data: Record<string, unknown>, seq?: number): void {
    this.ws.send(JSON.stringify(seq === undefined ? { v: 2, type, data } : { v: 2, type, seq, data }));
  }

  /** Waits until a message of `type` arrives (searching from the start). */
  async next(type: string, timeoutMs = 2000): Promise<{ type: string; data: Record<string, unknown> }> {
    await this.until(() => this.messages.some((m) => m.type === type), timeoutMs, `message ${type}`);
    const index = this.messages.findIndex((m) => m.type === type);
    return this.messages.splice(index, 1)[0]!;
  }

  async waitClosed(timeoutMs = 2000): Promise<{ code: number; reason: string }> {
    await this.until(() => this.closed !== undefined, timeoutMs, 'close');
    return this.closed!;
  }

  private notify(): void {
    for (const waiter of this.waiters.splice(0)) {
      waiter();
    }
  }

  private async until(check: () => boolean, timeoutMs: number, what: string): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!check()) {
      const left = deadline - Date.now();
      if (left <= 0) {
        throw new Error(`timed out waiting for ${what}; got ${JSON.stringify(this.messages)}`);
      }
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, Math.min(left, 50));
      });
    }
  }
}

export async function connect(path: string, cookie?: string): Promise<Response> {
  const headers: Record<string, string> = { Upgrade: 'websocket', Origin: ORIGIN };
  if (cookie) {
    headers['Cookie'] = cookie;
  }
  return SELF.fetch(`${ORIGIN}${path}`, { headers });
}

export async function openClient(path: string, cookie?: string): Promise<Client> {
  const response = await connect(path, cookie);
  if (!response.webSocket) {
    throw new Error(`no WebSocket: ${response.status} ${await response.text()}`);
  }
  return new Client(response.webSocket);
}

/** Seeds an invitation; returns the raw token for the link. */
export async function seedInvitation(options: { expiresAt?: number; redeemedAt?: number } = {}): Promise<string> {
  const token = `invite-${crypto.randomUUID()}`;
  const now = Date.now();
  await env.DB.prepare('INSERT INTO invitations (token_hash, created_at, expires_at, redeemed_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(await sha256Hex(token), now, options.expiresAt ?? now + 7 * 86_400_000, options.redeemedAt ?? null)
    .run();
  return token;
}

/** The browser hardening headers every shell page carries (D-64). */
export function expectShellHeaders(response: Response): void {
  expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
  expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(response.headers.get('Referrer-Policy')).toBe('same-origin');
}
