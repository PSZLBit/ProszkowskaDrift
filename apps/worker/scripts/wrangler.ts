import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const DATABASE = 'proszkowskadrift-accounts';
const workerDir = path.join(import.meta.dirname, '..');

/**
 * Runs one SQL statement on the accounts database, without a shell.
 * `persistTo` points a local run at another state folder (the e2e tests).
 */
export function d1Execute(sql: string, local: boolean, persistTo?: string): void {
  const wranglerPackage = createRequire(import.meta.url).resolve('wrangler/package.json');
  const bin = path.join(path.dirname(wranglerPackage), 'bin', 'wrangler.js');
  const target = local ? ['--local', ...(persistTo ? ['--persist-to', persistTo] : [])] : ['--remote'];
  try {
    execFileSync(process.execPath, [bin, 'd1', 'execute', DATABASE, ...target, '--command', sql], {
      cwd: workerDir,
      stdio: 'inherit',
    });
  } catch {
    console.error(`\nwrangler d1 execute failed (see above). Are the migrations applied (${local ? '--local' : '--remote'})?`);
    process.exit(1);
  }
}
