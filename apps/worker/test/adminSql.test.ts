import { describe, expect, it } from 'vitest';
import { deleteAccountSql, devSessionSql, invitationInsertSql, quote } from '../scripts/adminSql';

const HASH = 'a'.repeat(64);

describe('admin SQL', () => {
  it('builds the invitation insert from validated values', () => {
    expect(invitationInsertSql(HASH, 1000, 2000)).toBe(
      `INSERT INTO invitations (token_hash, created_at, expires_at) VALUES ('${HASH}', 1000, 2000);`,
    );
    expect(() => invitationInsertSql("x'; DROP TABLE accounts; --", 1000, 2000)).toThrow();
    expect(() => invitationInsertSql(HASH, 2000, 1000)).toThrow();
    expect(() => invitationInsertSql(HASH, 1.5, 2000)).toThrow();
  });

  it('quotes the e-mail for deletion', () => {
    expect(deleteAccountSql("o'brien@example.com")).toBe(
      "DELETE FROM accounts WHERE email = 'o''brien@example.com' RETURNING id, provider, email;",
    );
    expect(() => deleteAccountSql('not an e-mail')).toThrow();
    expect(() => quote('a\nb')).toThrow();
  });

  it('builds the dev host account and session from validated values', () => {
    const sql = devSessionSql(HASH, 1000, 2000);
    expect(sql).toContain("INSERT OR IGNORE INTO accounts");
    expect(sql).toContain(`VALUES ('${HASH}', 'dev-host', 1000, 2000);`);
    // Earlier dev host sessions are removed so they do not pile up locally.
    expect(sql).toContain("DELETE FROM sessions WHERE account_id = 'dev-host';");
    expect(sql.indexOf('DELETE FROM sessions')).toBeLessThan(sql.indexOf('INSERT INTO sessions'));
    expect(() => devSessionSql('nope', 1000, 2000)).toThrow();
  });
});
