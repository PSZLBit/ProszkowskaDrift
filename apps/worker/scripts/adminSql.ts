/**
 * SQL for the admin scripts (D-58). `wrangler d1 execute --command` takes no
 * bound parameters, so every value is validated or quoted here.
 */
const HEX_HASH = /^[0-9a-f]{64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+$/;

function integer(value: number, name: string): string {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return String(value);
}

/** SQL string literal; refuses control characters. */
export function quote(text: string): string {
  if (/[\u0000-\u001f\u007f]/.test(text)) {
    throw new Error('control characters are not allowed');
  }
  return `'${text.replaceAll("'", "''")}'`;
}

export function invitationInsertSql(tokenHash: string, createdAt: number, expiresAt: number): string {
  if (!HEX_HASH.test(tokenHash)) {
    throw new Error('token hash must be 64 lowercase hex characters');
  }
  if (expiresAt <= createdAt) {
    throw new Error('expiry must be after creation');
  }
  return `INSERT INTO invitations (token_hash, created_at, expires_at) VALUES ('${tokenHash}', ${integer(createdAt, 'createdAt')}, ${integer(expiresAt, 'expiresAt')});`;
}

/** Deletes the account with this e-mail; sessions cascade, invitations keep a NULL account id. */
export function deleteAccountSql(email: string): string {
  if (!EMAIL.test(email) || email.length > 320) {
    throw new Error('not an e-mail address');
  }
  return `DELETE FROM accounts WHERE email = ${quote(email)} RETURNING id, provider, email;`;
}

/** The fixed local account the dev host signs in as (development database only). */
export const DEV_ACCOUNT_ID = 'dev-host';

/**
 * A local gamemaster account and one session for the dev host script (D-60)
 * and the end-to-end test (D-61);
 * earlier dev host sessions are removed so they do not pile up.
 */
export function devSessionSql(sessionHash: string, createdAt: number, expiresAt: number): string {
  if (!HEX_HASH.test(sessionHash)) {
    throw new Error('session hash must be 64 lowercase hex characters');
  }
  if (expiresAt <= createdAt) {
    throw new Error('expiry must be after creation');
  }
  const created = integer(createdAt, 'createdAt');
  return [
    `INSERT OR IGNORE INTO accounts (id, provider, provider_user_id, email, created_at) VALUES ('${DEV_ACCOUNT_ID}', 'github', '${DEV_ACCOUNT_ID}', 'dev-host@localhost', ${created});`,
    `DELETE FROM sessions WHERE account_id = '${DEV_ACCOUNT_ID}';`,
    `INSERT INTO sessions (id_hash, account_id, created_at, expires_at) VALUES ('${sessionHash}', '${DEV_ACCOUNT_ID}', ${created}, ${integer(expiresAt, 'expiresAt')});`,
  ].join(' ');
}
