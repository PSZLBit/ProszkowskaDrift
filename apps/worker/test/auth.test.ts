import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { githubCallback } from '../src/auth';
import { sha256Hex } from '../src/crypto';
import type { Fetcher } from '../src/github';
import { ORIGIN, seedInvitation } from './helpers';

let user = 1000;

/** A fake GitHub that accepts `code1` and returns the given user. */
function fakeGitHub(identity: { id: number; email: string; verified?: boolean }): Fetcher {
  return async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://github.com/login/oauth/access_token') {
      return Response.json({ access_token: 'gho_test' });
    }
    if (url === 'https://api.github.com/user') {
      return Response.json({ id: identity.id });
    }
    if (url === 'https://api.github.com/user/emails') {
      return Response.json([{ email: identity.email, primary: true, verified: identity.verified ?? true }]);
    }
    return new Response('not found', { status: 404 });
  };
}

function setCookies(response: Response): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const header of response.headers.getSetCookie()) {
    const [pair = ''] = header.split(';');
    const index = pair.indexOf('=');
    cookies.set(pair.slice(0, index), header);
  }
  return cookies;
}

function cookieValue(header: string | undefined): string {
  const [pair = ''] = (header ?? '').split(';');
  return pair.slice(pair.indexOf('=') + 1);
}

/** Starts sign-in (optionally from an invitation) and returns the OAuth cookie and state. */
async function start(path: string): Promise<{ oauthCookie: string; state: string; response: Response }> {
  const response = await SELF.fetch(`${ORIGIN}${path}`, { redirect: 'manual' });
  const header = setCookies(response).get('__Host-pd_oauth');
  const state = new URL(response.headers.get('Location') ?? 'https://x').searchParams.get('state') ?? '';
  return { oauthCookie: `__Host-pd_oauth=${cookieValue(header)}`, state, response };
}

async function callback(
  oauthCookie: string,
  query: string,
  identity: { id: number; email: string; verified?: boolean },
): Promise<Response> {
  return githubCallback(
    new Request(`${ORIGIN}/auth/github/callback?${query}`, { headers: { Cookie: oauthCookie } }),
    env,
    fakeGitHub(identity),
  );
}

async function signInVia(path: string, identity: { id: number; email: string }): Promise<Response> {
  const { oauthCookie, state } = await start(path);
  return callback(oauthCookie, `code=code1&state=${state}`, identity);
}

describe('sign-in start', () => {
  it('redirects to GitHub and sets a short-lived OAuth cookie', async () => {
    const { response, state } = await start('/auth/github/start');
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('Location') ?? '');
    expect(location.origin + location.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(location.searchParams.get('client_id')).toBe('test-client-id');
    expect(location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/auth/github/callback`);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const header = setCookies(response).get('__Host-pd_oauth') ?? '';
    expect(header).toContain('HttpOnly');
    expect(header).toContain('Secure');
    expect(header).toContain('SameSite=Lax');
    expect(header).toContain('Max-Age=600');
  });
});

describe('invitation links', () => {
  it('starts sign-in for a usable invitation', async () => {
    const token = await seedInvitation();
    const { response, oauthCookie } = await start(`/invite/${token}`);
    expect(response.status).toBe(302);
    expect(oauthCookie.endsWith(`.${token}`)).toBe(true);
  });

  it('refuses an unknown, expired, used, or malformed invitation', async () => {
    const expired = await seedInvitation({ expiresAt: Date.now() - 1 });
    const used = await seedInvitation({ redeemedAt: Date.now() - 1 });
    for (const token of ['unknown-token-0123456789', expired, used, 'short']) {
      const response = await SELF.fetch(`${ORIGIN}/invite/${token}`, { redirect: 'manual' });
      expect(response.status).toBe(410);
      expect(response.headers.get('Content-Type')).toContain('text/html');
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });
});

describe('GitHub callback', () => {
  it('creates an account from an invitation, signs in, and allows room creation', async () => {
    const token = await seedInvitation();
    const id = ++user;
    const response = await signInVia(`/invite/${token}`, { id, email: 'gm@example.com' });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/');
    const cookies = setCookies(response);
    expect(cookies.get('__Host-pd_oauth')).toContain('Max-Age=0');
    const session = cookies.get('__Host-pd_session') ?? '';
    expect(session).toContain('HttpOnly');
    expect(session).toContain('Max-Age=2592000');
    const cookie = `__Host-pd_session=${cookieValue(session)}`;

    expect(await (await SELF.fetch(`${ORIGIN}/api/me`, { headers: { Cookie: cookie } })).json()).toEqual({
      provider: 'github',
      email: 'gm@example.com',
    });
    const room = await SELF.fetch(`${ORIGIN}/api/rooms`, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: 'proszkowska-drift' }),
    });
    expect(room.status).toBe(201);

    const redeemed = await env.DB.prepare('SELECT redeemed_at FROM invitations WHERE token_hash = ?1')
      .bind(await sha256Hex(token))
      .first('redeemed_at');
    expect(redeemed).toBeTypeOf('number');
  });

  it('refuses the same invitation for a second GitHub user', async () => {
    const token = await seedInvitation();
    expect((await signInVia(`/invite/${token}`, { id: ++user, email: 'a@example.com' })).status).toBe(302);
    const second = await signInVia(`/auth/github/start`, { id: ++user, email: 'b@example.com' });
    expect(second.status).toBe(403);
  });

  it('refuses a new user without an invitation and writes nothing', async () => {
    const id = ++user;
    const response = await signInVia('/auth/github/start', { id, email: 'nobody@example.com' });
    expect(response.status).toBe(403);
    expect(await response.text()).toContain('invitation');
    expect(setCookies(response).has('__Host-pd_session')).toBe(false);
    const row = await env.DB.prepare('SELECT 1 FROM accounts WHERE provider_user_id = ?1').bind(String(id)).first();
    expect(row).toBeNull();
  });

  it('signs in an existing gamemaster without an invitation', async () => {
    const id = ++user;
    await signInVia(`/invite/${await seedInvitation()}`, { id, email: 'gm@example.com' });
    const again = await signInVia('/auth/github/start', { id, email: 'renamed@example.com' });
    expect(again.status).toBe(302);
    const email = await env.DB.prepare('SELECT email FROM accounts WHERE provider_user_id = ?1').bind(String(id)).first('email');
    expect(email).toBe('renamed@example.com');
  });

  it('refuses a mismatched state, a missing cookie, and a denied consent', async () => {
    const { oauthCookie, state } = await start('/auth/github/start');
    const identity = { id: ++user, email: 'x@example.com' };
    expect((await callback(oauthCookie, `code=code1&state=wrong-state-0123456789`, identity)).status).toBe(400);
    expect((await callback('', `code=code1&state=${state}`, identity)).status).toBe(400);
    expect((await callback(oauthCookie, `error=access_denied&state=${state}`, identity)).status).toBe(400);
  });

  it('refuses a GitHub account without a verified e-mail', async () => {
    const token = await seedInvitation();
    const { oauthCookie, state } = await start(`/invite/${token}`);
    const response = await callback(oauthCookie, `code=code1&state=${state}`, { id: ++user, email: 'x@example.com', verified: false });
    expect(response.status).toBe(403);
  });

  it('reports an unreachable GitHub', async () => {
    const { oauthCookie, state } = await start('/auth/github/start');
    const response = await githubCallback(
      new Request(`${ORIGIN}/auth/github/callback?code=code1&state=${state}`, { headers: { Cookie: oauthCookie } }),
      env,
      async () => new Response('down', { status: 503 }),
    );
    expect(response.status).toBe(502);
  });
});

describe('GET /api/me', () => {
  it('needs a session', async () => {
    const response = await SELF.fetch(`${ORIGIN}/api/me`);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'auth_required' });
  });
});
