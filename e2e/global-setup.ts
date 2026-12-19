import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { devSessionSql } from '../apps/worker/scripts/adminSql.ts';
import { d1Execute } from '../apps/worker/scripts/wrangler.ts';
import { ORIGIN } from './playwright.config.ts';

export const STORAGE_STATE = path.join(import.meta.dirname, '.auth', 'gamemaster.json');

/**
 * Signs in the local dev gamemaster without GitHub: a session row in the e2e
 * D1 state and its cookie in a Playwright storage state (as dev-host did).
 */
export default function globalSetup(): void {
  const sessionId = randomBytes(32).toString('base64url');
  const now = Date.now();
  const hash = createHash('sha256').update(sessionId).digest('hex');
  d1Execute(devSessionSql(hash, now, now + 3_600_000), true, '../../e2e/.wrangler');
  mkdirSync(path.dirname(STORAGE_STATE), { recursive: true });
  const cookie = {
    name: '__Host-pd_session',
    value: sessionId,
    domain: new URL(ORIGIN).hostname,
    path: '/',
    expires: Math.floor(now / 1000) + 3600,
    httpOnly: true,
    secure: true,
    sameSite: 'Lax' as const,
  };
  writeFileSync(STORAGE_STATE, JSON.stringify({ cookies: [cookie], origins: [] }));
}
