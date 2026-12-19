import { describe, expect, it } from 'vitest';
import { authorizeUrl, exchangeCode, fetchIdentity, pkceChallenge, revokeToken, type Fetcher } from '../src/github';

type Call = { url: string; init: RequestInit | undefined };

function fakeGitHub(routes: Record<string, () => Response>): { fetcher: Fetcher; calls: Call[] } {
  const calls: Call[] = [];
  const fetcher: Fetcher = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    const route = routes[url];
    return route ? route() : new Response('not found', { status: 404 });
  };
  return { fetcher, calls };
}

const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const USER_URL = 'https://api.github.com/user';
const EMAILS_URL = 'https://api.github.com/user/emails';
const json = (body: unknown, status = 200) => () => Response.json(body, { status });

describe('pkceChallenge', () => {
  it('matches the RFC 7636 example', async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
});

describe('authorizeUrl', () => {
  it('asks only for the e-mail scope with state and PKCE', () => {
    const url = new URL(
      authorizeUrl({ clientId: 'cid', redirectUri: 'https://pd.example.com/auth/github/callback', state: 's1', challenge: 'c1' }),
    );
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'cid',
      redirect_uri: 'https://pd.example.com/auth/github/callback',
      scope: 'user:email',
      state: 's1',
      code_challenge: 'c1',
      code_challenge_method: 'S256',
      allow_signup: 'false',
    });
  });
});

describe('exchangeCode', () => {
  const params = {
    clientId: 'cid',
    clientSecret: 'secret',
    code: 'code1',
    redirectUri: 'https://pd.example.com/auth/github/callback',
    verifier: 'v1',
  };

  it('posts the code with the verifier and returns the access token', async () => {
    const { fetcher, calls } = fakeGitHub({ [TOKEN_URL]: json({ access_token: 'gho_abc', token_type: 'bearer' }) });
    expect(await exchangeCode(params, fetcher)).toBe('gho_abc');
    const call = calls[0]!;
    expect(call.init?.method).toBe('POST');
    expect(new Headers(call.init?.headers).get('Accept')).toBe('application/json');
    expect(Object.fromEntries(new URLSearchParams(String(call.init?.body)))).toEqual({
      client_id: 'cid',
      client_secret: 'secret',
      code: 'code1',
      redirect_uri: 'https://pd.example.com/auth/github/callback',
      code_verifier: 'v1',
    });
  });

  it('returns undefined for an OAuth error or a failed request', async () => {
    expect(await exchangeCode(params, fakeGitHub({ [TOKEN_URL]: json({ error: 'bad_verification_code' }) }).fetcher)).toBeUndefined();
    expect(await exchangeCode(params, fakeGitHub({ [TOKEN_URL]: json({}, 500) }).fetcher)).toBeUndefined();
    expect(await exchangeCode(params, fakeGitHub({ [TOKEN_URL]: () => new Response('<html>') }).fetcher)).toBeUndefined();
  });
});

describe('fetchIdentity', () => {
  it('returns the numeric user id and the primary verified e-mail', async () => {
    const { fetcher, calls } = fakeGitHub({
      [USER_URL]: json({ id: 42, login: 'octo', name: 'Not Stored' }),
      [EMAILS_URL]: json([
        { email: 'old@example.com', primary: false, verified: true },
        { email: 'gm@example.com', primary: true, verified: true },
      ]),
    });
    expect(await fetchIdentity('gho_abc', fetcher)).toEqual({ ok: true, id: '42', email: 'gm@example.com' });
    for (const call of calls) {
      const headers = new Headers(call.init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer gho_abc');
      expect(headers.get('User-Agent')).toBeTruthy();
    }
  });

  it('refuses an account without a verified primary e-mail', async () => {
    const unverified = fakeGitHub({
      [USER_URL]: json({ id: 42 }),
      [EMAILS_URL]: json([{ email: 'gm@example.com', primary: true, verified: false }]),
    });
    expect(await fetchIdentity('t', unverified.fetcher)).toEqual({ ok: false, reason: 'email_unverified' });
    const none = fakeGitHub({ [USER_URL]: json({ id: 42 }), [EMAILS_URL]: json([]) });
    expect(await fetchIdentity('t', none.fetcher)).toEqual({ ok: false, reason: 'email_unverified' });
  });

  it('reports a provider failure', async () => {
    const broken = fakeGitHub({ [USER_URL]: json({ message: 'Bad credentials' }, 401) });
    expect(await fetchIdentity('t', broken.fetcher)).toEqual({ ok: false, reason: 'provider_error' });
    const noId = fakeGitHub({ [USER_URL]: json({ login: 'x' }), [EMAILS_URL]: json([]) });
    expect(await fetchIdentity('t', noId.fetcher)).toEqual({ ok: false, reason: 'provider_error' });
  });
});

describe('revokeToken', () => {
  const REVOKE_URL = 'https://api.github.com/applications/client-1/token';

  it('deletes the token with the app credentials', async () => {
    const { fetcher, calls } = fakeGitHub({ [REVOKE_URL]: () => new Response(null, { status: 204 }) });
    expect(await revokeToken({ clientId: 'client-1', clientSecret: 'secret-1', token: 'gho_abc' }, fetcher)).toBe(true);
    expect(calls[0]?.url).toBe(REVOKE_URL);
    expect(calls[0]?.init?.method).toBe('DELETE');
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe(`Basic ${btoa('client-1:secret-1')}`);
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ access_token: 'gho_abc' });
  });

  it('returns false instead of throwing when GitHub fails', async () => {
    const failing = fakeGitHub({ [REVOKE_URL]: () => new Response('down', { status: 503 }) });
    expect(await revokeToken({ clientId: 'client-1', clientSecret: 'secret-1', token: 't' }, failing.fetcher)).toBe(false);
    const throwing: Fetcher = async () => {
      throw new Error('network');
    };
    expect(await revokeToken({ clientId: 'client-1', clientSecret: 'secret-1', token: 't' }, throwing)).toBe(false);
  });
});
