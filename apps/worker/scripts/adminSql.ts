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
