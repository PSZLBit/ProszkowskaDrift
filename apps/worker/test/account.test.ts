import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { openClient, ORIGIN, seedSession } from './helpers';

function send(path: string, method: string, cookie: string | undefined, origin: string | null = ORIGIN): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cookie) {
    headers['Cookie'] = cookie;
  }
  if (origin) {
    headers['Origin'] = origin;
  }
  return SELF.fetch(`${ORIGIN}${path}`, {
    method,
    headers,
    ...(method === 'POST' && path === '/api/rooms' ? { body: JSON.stringify({ gameId: 'proszkowska-drift' }) } : {}),
  });
}

describe('POST /auth/logout', () => {
  it('ends the session and clears the cookie', async () => {
    const { cookie } = await seedSession();
    const response = await send('/auth/logout', 'POST', cookie);
    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()[0]).toMatch(/^__Host-pd_session=; .*Max-Age=0/);
    expect((await send('/api/rooms', 'POST', cookie)).status).toBe(401);
    expect((await SELF.fetch(`${ORIGIN}/api/me`, { headers: { Cookie: cookie } })).status).toBe(401);
  });

  it('succeeds without a session', async () => {
    expect((await send('/auth/logout', 'POST', undefined)).status).toBe(204);
  });
});

describe('DELETE /api/account', () => {
  it('deletes the account and all its sessions', async () => {
    const { cookie, accountId } = await seedSession();
    const response = await send('/api/account', 'DELETE', cookie);
    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()[0]).toContain('Max-Age=0');
    expect(await env.DB.prepare('SELECT 1 FROM accounts WHERE id = ?1').bind(accountId).first()).toBeNull();
    expect(await env.DB.prepare('SELECT 1 FROM sessions WHERE account_id = ?1').bind(accountId).first()).toBeNull();
    expect((await send('/api/rooms', 'POST', cookie)).status).toBe(401);
  });

  it('needs a session', async () => {
    expect((await send('/api/account', 'DELETE', undefined)).status).toBe(401);
  });
});

describe('cross-origin requests', () => {
  it('are refused on every cookie-authenticated state change', async () => {
    const { cookie, accountId } = await seedSession();
    for (const origin of ['https://evil.example', null]) {
      expect((await send('/api/rooms', 'POST', cookie, origin)).status).toBe(403);
      expect((await send('/auth/logout', 'POST', cookie, origin)).status).toBe(403);
      expect((await send('/api/account', 'DELETE', cookie, origin)).status).toBe(403);
    }
    expect(await env.DB.prepare('SELECT 1 AS ok FROM accounts WHERE id = ?1').bind(accountId).first('ok')).toBe(1);
  });

  it('are refused on the host socket', async () => {
    const { cookie } = await seedSession();
    const response = await SELF.fetch(`${ORIGIN}/ws/host/K7M2Q`, {
      headers: { Upgrade: 'websocket', Cookie: cookie, Origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
    // Past the Origin check, an unknown room closes the socket (D-60).
    const host = await openClient('/ws/host/K7M2Q', cookie);
    expect(await host.waitClosed()).toMatchObject({ code: 4000, reason: 'room_not_found' });
  });
});

describe('D1 contents', () => {
  it('holds only accounts, invitations, and sessions', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map((row) => row.name)).toEqual(['accounts', 'invitations', 'sessions']);
  });
});
