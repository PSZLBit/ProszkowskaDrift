import { env } from 'cloudflare:test';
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
