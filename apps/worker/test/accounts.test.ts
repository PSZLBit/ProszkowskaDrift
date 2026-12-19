import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import {
  SESSION_TTL_MS,
  createSession,
  deleteAccount,
  deleteSession,
  getAccount,
  isInvitationValid,
  signIn,
} from '../src/accounts';
import { sha256Hex } from '../src/crypto';
import { getSession } from '../src/session';
import { ORIGIN, seedInvitation } from './helpers';

const db = () => env.DB;
let user = 0;
const nextUser = () => `gh-${++user}-${crypto.randomUUID()}`;

function cookieRequest(id: string): Request {
  return new Request(ORIGIN, { headers: { Cookie: `__Host-pd_session=${id}` } });
}

async function invitation(token: string) {
  return db()
    .prepare('SELECT redeemed_at AS redeemedAt, account_id AS accountId FROM invitations WHERE token_hash = ?1')
    .bind(await sha256Hex(token))
    .first<{ redeemedAt: number | null; accountId: string | null }>();
}

describe('invitations', () => {
  it('reports whether a link is usable', async () => {
    const now = Date.now();
    expect(await isInvitationValid(db(), await seedInvitation(), now)).toBe(true);
    expect(await isInvitationValid(db(), await seedInvitation({ expiresAt: now - 1 }), now)).toBe(false);
    expect(await isInvitationValid(db(), await seedInvitation({ redeemedAt: now - 1 }), now)).toBe(false);
    expect(await isInvitationValid(db(), 'unknown-token', now)).toBe(false);
  });

  it('creates an account once and marks the invitation redeemed', async () => {
    const token = await seedInvitation();
    const now = Date.now();
    const first = await signIn(db(), { providerUserId: nextUser(), email: 'a@example.com', inviteToken: token, now });
    expect(first.ok).toBe(true);
    const accountId = first.ok ? first.accountId : '';
    expect(await invitation(token)).toEqual({ redeemedAt: now, accountId });
    expect(await getAccount(db(), accountId)).toEqual({ provider: 'github', email: 'a@example.com' });

    const second = await signIn(db(), { providerUserId: nextUser(), email: 'b@example.com', inviteToken: token, now });
    expect(second).toEqual({ ok: false, reason: 'no_account' });
  });

  it('refuses an expired invitation and writes no account', async () => {
    const now = Date.now();
    const token = await seedInvitation({ expiresAt: now - 1 });
    const providerUserId = nextUser();
    expect(await signIn(db(), { providerUserId, email: 'x@example.com', inviteToken: token, now })).toEqual({
      ok: false,
      reason: 'no_account',
    });
    const row = await db().prepare('SELECT 1 FROM accounts WHERE provider_user_id = ?1').bind(providerUserId).first();
    expect(row).toBeNull();
  });

  it('refuses a new user without an invitation', async () => {
    expect(await signIn(db(), { providerUserId: nextUser(), email: 'x@example.com', now: Date.now() })).toEqual({
      ok: false,
      reason: 'no_account',
    });
  });

  it('gives one account when two people redeem the same link at once', async () => {
    const token = await seedInvitation();
    const now = Date.now();
    const results = await Promise.all(
      [nextUser(), nextUser(), nextUser()].map((providerUserId) =>
        signIn(db(), { providerUserId, email: `${providerUserId}@example.com`, inviteToken: token, now }),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
  });

  it('signs in an existing account and uses up the invitation it came with', async () => {
    const providerUserId = nextUser();
    const created = await signIn(db(), {
      providerUserId,
      email: 'old@example.com',
      inviteToken: await seedInvitation(),
      now: 1000,
    });
    const forwarded = await seedInvitation();
    const again = await signIn(db(), { providerUserId, email: 'new@example.com', inviteToken: forwarded, now: 2000 });
    expect(again).toEqual(created);
    const accountId = again.ok ? again.accountId : '';
    expect(await getAccount(db(), accountId)).toEqual({ provider: 'github', email: 'new@example.com' });
    const login = await db().prepare('SELECT last_login_at AS t FROM accounts WHERE id = ?1').bind(accountId).first('t');
    expect(login).toBe(2000);
    expect(await invitation(forwarded)).toEqual({ redeemedAt: 2000, accountId });
    expect(await signIn(db(), { providerUserId: nextUser(), email: 'b@example.com', inviteToken: forwarded, now: 3000 })).toEqual({
      ok: false,
      reason: 'no_account',
    });
  });
});

describe('sessions', () => {
  async function account(): Promise<string> {
    const result = await signIn(db(), {
      providerUserId: nextUser(),
      email: 'gm@example.com',
      inviteToken: await seedInvitation(),
      now: Date.now(),
    });
    if (!result.ok) {
      throw new Error('account not created');
    }
    return result.accountId;
  }

  it('creates a session that getSession finds and deleteSession removes', async () => {
    const accountId = await account();
    const now = Date.now();
    const id = await createSession(db(), accountId, now);
    expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await getSession(cookieRequest(id), db(), now)).toEqual({ accountId });
    expect(await getSession(cookieRequest(id), db(), now + SESSION_TTL_MS)).toBeUndefined();
    // Only the hash is stored, never the raw cookie id.
    const raw = await db().prepare('SELECT COUNT(*) AS n FROM sessions WHERE id_hash = ?1').bind(id).first('n');
    expect(raw).toBe(0);

    await deleteSession(db(), id);
    expect(await getSession(cookieRequest(id), db(), now)).toBeUndefined();
  });

  it('prunes the account’s expired sessions on sign-in', async () => {
    const accountId = await account();
    await createSession(db(), accountId, 1000);
    await createSession(db(), accountId, Date.now());
    const count = await db().prepare('SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?1').bind(accountId).first('n');
    expect(count).toBe(1);
  });

  it('deletes an account with its sessions and keeps the invitation row', async () => {
    const token = await seedInvitation();
    const result = await signIn(db(), { providerUserId: nextUser(), email: 'gone@example.com', inviteToken: token, now: Date.now() });
    const accountId = result.ok ? result.accountId : '';
    const id = await createSession(db(), accountId, Date.now());

    await deleteAccount(db(), accountId);
    expect(await getAccount(db(), accountId)).toBeUndefined();
    expect(await getSession(cookieRequest(id), db(), Date.now())).toBeUndefined();
    const sessions = await db().prepare('SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?1').bind(accountId).first('n');
    expect(sessions).toBe(0);
    expect((await invitation(token))?.accountId).toBeNull();
  });
});
