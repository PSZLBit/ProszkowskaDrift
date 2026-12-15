import { expect, test } from '@playwright/test';

/** Read-only view exposed by src/main.ts for this smoke test. */
interface SmokeView {
  phase: () => string;
  carCount: () => number;
}

declare global {
  interface Window {
    __pdSmoke?: SmokeView;
  }
}

test('page loads, renders four cars, starts the debug round, and logs no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#app canvas')).toBeVisible();
  await page.waitForFunction(() => window.__pdSmoke !== undefined);

  const view = await page.evaluate(() => ({ phase: window.__pdSmoke?.phase(), cars: window.__pdSmoke?.carCount() }));
  expect(view.cars).toBe(4);
  expect(view.phase).toBe('attract');

  await page.locator('#app canvas').click();
  await page.keyboard.press('F12');
  await expect.poll(() => page.evaluate(() => window.__pdSmoke?.phase())).toBe('playing');

  expect(errors).toEqual([]);
});
