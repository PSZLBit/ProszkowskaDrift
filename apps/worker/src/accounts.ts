import { randomToken, sha256Hex } from './crypto';

/**
 * Gamemaster accounts, invitations, and sessions in D1 (D-54, D-58). Only the
 * GitHub user id, the e-mail, and dates are stored. Invitation tokens and
 * session ids are stored as SHA-256 hashes.
 */
export const SESSION_TTL_MS = 30 * 86_400_000;

export type SignInResult = { ok: true; accountId: string } | { ok: false; reason: 'no_account' };

export async function isInvitationValid(db: D1Database, token: string, now: number): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 AS ok FROM invitations WHERE token_hash = ?1 AND redeemed_at IS NULL AND expires_at > ?2')
    .bind(await sha256Hex(token), now)
    .first();
  return row !== null;
}

async function existingAccount(db: D1Database, providerUserId: string, email: string, now: number): Promise<string | undefined> {
  const row = await db
    .prepare(
      `UPDATE accounts SET email = ?2, last_login_at = ?3
        WHERE provider = 'github' AND provider_user_id = ?1
        RETURNING id`,
    )
    .bind(providerUserId, email, now)
    .first<{ id: string }>();
  return row?.id;
}

/**
 * Signs in a GitHub user. An existing account is updated, and an invitation it
 * came with is used up, so a forwarded link cannot create a second account. A
 * new user needs a valid invitation, which is redeemed in the same transaction
 * that creates the account, so one link gives at most one account.
 */
export async function signIn(
  db: D1Database,
  params: { providerUserId: string; email: string; inviteToken?: string | undefined; now: number },
): Promise<SignInResult> {
  const { providerUserId, email, inviteToken, now } = params;
  const existing = await existingAccount(db, providerUserId, email, now);
  if (existing) {
    if (inviteToken) {
      await db
        .prepare(
          `UPDATE invitations SET redeemed_at = ?2, account_id = ?3
            WHERE token_hash = ?1 AND redeemed_at IS NULL AND expires_at > ?2`,
        )
        .bind(await sha256Hex(inviteToken), now, existing)
        .run();
    }
    return { ok: true, accountId: existing };
  }
  if (!inviteToken) {
    return { ok: false, reason: 'no_account' };
  }
  const tokenHash = await sha256Hex(inviteToken);
  const accountId = crypto.randomUUID();
  try {
    const [, redeemed] = await db.batch([
      db
        .prepare(
          `INSERT INTO accounts (id, provider, provider_user_id, email, created_at, last_login_at)
           SELECT ?1, 'github', ?2, ?3, ?4, ?4
            WHERE EXISTS (SELECT 1 FROM invitations
                           WHERE token_hash = ?5 AND redeemed_at IS NULL AND expires_at > ?4)`,
        )
        .bind(accountId, providerUserId, email, now, tokenHash),
      db
        .prepare(
          `UPDATE invitations SET redeemed_at = ?2, account_id = ?3
            WHERE token_hash = ?1 AND redeemed_at IS NULL AND expires_at > ?2
              AND EXISTS (SELECT 1 FROM accounts WHERE id = ?3)`,
        )
        .bind(tokenHash, now, accountId),
    ]);
    if (redeemed?.meta.changes === 1) {
      return { ok: true, accountId };
    }
    return { ok: false, reason: 'no_account' };
  } catch {
    // The same GitHub user signed in twice at once; the other request created the account.
    const raced = await existingAccount(db, providerUserId, email, now);
    return raced ? { ok: true, accountId: raced } : { ok: false, reason: 'no_account' };
  }
}

export async function getAccount(db: D1Database, accountId: string): Promise<{ provider: string; email: string } | undefined> {
  const row = await db
    .prepare('SELECT provider, email FROM accounts WHERE id = ?1')
    .bind(accountId)
    .first<{ provider: string; email: string }>();
  return row ?? undefined;
}

/** Creates a session and returns the raw id for the cookie; prunes the account's expired sessions. */
export async function createSession(db: D1Database, accountId: string, now: number): Promise<string> {
  const id = randomToken();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE account_id = ?1 AND expires_at <= ?2').bind(accountId, now),
    db
      .prepare('INSERT INTO sessions (id_hash, account_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(await sha256Hex(id), accountId, now, now + SESSION_TTL_MS),
  ]);
  return id;
}

export async function deleteSession(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE id_hash = ?1').bind(await sha256Hex(id)).run();
}

/** Deletes the account; its sessions cascade and its invitation keeps a NULL account id. */
export async function deleteAccount(db: D1Database, accountId: string): Promise<void> {
  await db.prepare('DELETE FROM accounts WHERE id = ?1').bind(accountId).run();
}
