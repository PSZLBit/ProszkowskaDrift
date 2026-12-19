import { sha256Hex } from './crypto';

/** Gamemaster session cookie (D-54). `__Host-` binds it to this origin over HTTPS. */
export const SESSION_COOKIE = '__Host-pd_session';

export type Session = { accountId: string };

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('Cookie');
  if (!header) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

/**
 * Returns the signed-in gamemaster for this request, or undefined. The cookie
 * holds a random id; D1 stores only its hash, joined to an existing account.
 */
export async function getSession(request: Request, db: D1Database, now: number): Promise<Session | undefined> {
  const id = readCookie(request, SESSION_COOKIE);
  if (!id || id.length > 128) {
    return undefined;
  }
  const row = await db
    .prepare(
      `SELECT sessions.account_id AS accountId
         FROM sessions JOIN accounts ON accounts.id = sessions.account_id
        WHERE sessions.id_hash = ?1 AND sessions.expires_at > ?2`,
    )
    .bind(await sha256Hex(id), now)
    .first<{ accountId: string }>();
  return row ? { accountId: row.accountId } : undefined;
}
