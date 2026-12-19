import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { getSession, readCookie } from '../src/session';
import { ORIGIN, seedSession } from './helpers';

function request(cookie?: string): Request {
  return new Request(ORIGIN, cookie ? { headers: { Cookie: cookie } } : {});
}

describe('readCookie', () => {
  it('finds a cookie among others', () => {
    expect(readCookie(request('a=1; __Host-pd_session=abc ; b=2'), '__Host-pd_session')).toBe('abc');
    expect(readCookie(request('a=1'), '__Host-pd_session')).toBeUndefined();
    expect(readCookie(request(), '__Host-pd_session')).toBeUndefined();
  });
});

describe('getSession', () => {
  it('returns the account of a valid session', async () => {
    const { cookie, accountId } = await seedSession();
    expect(await getSession(request(cookie), env.DB, Date.now())).toEqual({ accountId });
  });

  it('rejects a missing, unknown, or expired session', async () => {
    expect(await getSession(request(), env.DB, Date.now())).toBeUndefined();
    expect(await getSession(request('__Host-pd_session=nope'), env.DB, Date.now())).toBeUndefined();
    const { cookie } = await seedSession({ expiresAt: Date.now() - 1 });
    expect(await getSession(request(cookie), env.DB, Date.now())).toBeUndefined();
  });

  it('rejects the session of a deleted account', async () => {
    const { cookie, accountId } = await seedSession();
    await env.DB.prepare('DELETE FROM accounts WHERE id = ?1').bind(accountId).run();
    expect(await getSession(request(cookie), env.DB, Date.now())).toBeUndefined();
  });
});
