/**
 * Issues a single-use gamemaster invitation (D-54, D-58).
 *   npm run invite -w @pd/worker -- --origin https://<worker host> [--days 7] [--local]
 * Only the SHA-256 hash of the token is written to D1; the link is printed once.
 */
import { createHash, randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { invitationInsertSql } from './adminSql.ts';
import { d1Execute } from './wrangler.ts';

const { values } = parseArgs({
  options: {
    origin: { type: 'string' },
    days: { type: 'string', default: '7' },
    local: { type: 'boolean', default: false },
  },
});

const origin = values.origin ? new URL(values.origin).origin : undefined;
const days = Number(values.days);
if (!origin || !Number.isInteger(days) || days < 1 || days > 30) {
  console.error('Usage: npm run invite -w @pd/worker -- --origin <https://worker host> [--days 1-30] [--local]');
  process.exit(1);
}

const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
const now = Date.now();
d1Execute(invitationInsertSql(hash, now, now + days * 86_400_000), values.local);
console.log(`\nInvitation (single use, expires in ${days} days):\n${origin}/invite/${token}\n`);
