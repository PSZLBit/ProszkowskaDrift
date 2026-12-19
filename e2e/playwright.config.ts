import { defineConfig, devices } from '@playwright/test';

// End-to-end test of the hosted platform (H5, D-61): one signed-in host page
// and two phone contexts against `wrangler dev` with its own local state.
// The front ends must be built first (`npm run build`).
export const PORT = 8799;
export const ORIGIN = `http://localhost:${PORT}`;
/** Relative to apps/worker, where wrangler runs. */
const PERSIST = '../../e2e/.wrangler';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : 'list',
  outputDir: 'test-results',
  globalSetup: './global-setup.ts',
  use: { baseURL: ORIGIN, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } } }],
  webServer: {
    command: [
      `npx -w @pd/worker wrangler d1 migrations apply proszkowskadrift-accounts --local --persist-to ${PERSIST}`,
      `npx -w @pd/worker wrangler dev --port ${PORT} --persist-to ${PERSIST} --show-interactive-dev-session=false`,
    ].join(' && '),
    cwd: '..',
    url: `${ORIGIN}/api/me`,
    // /api/me answers 401 when signed out; any answer means the Worker is up.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
