/**
 * Deletes a gamemaster account by e-mail on request (D-54, D-58).
 *   npm run account:delete -w @pd/worker -- --email <address> [--local]
 */
import { parseArgs } from 'node:util';
import { deleteAccountSql } from './adminSql.ts';
import { d1Execute } from './wrangler.ts';

const { values } = parseArgs({
  options: { email: { type: 'string' }, local: { type: 'boolean', default: false } },
});
if (!values.email) {
  console.error('Usage: npm run account:delete -w @pd/worker -- --email <address> [--local]');
  process.exit(1);
}
d1Execute(deleteAccountSql(values.email), values.local);
console.log('Deleted rows are listed above; an empty result means no account had this e-mail.');
