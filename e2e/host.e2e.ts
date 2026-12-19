import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { STORAGE_STATE } from './global-setup.ts';

const PHONE = devices['Pixel 7 landscape'];

async function phone(browser: Browser, code: string): Promise<Page> {
  const context = await browser.newContext({ ...PHONE });
  const page = await context.newPage();
  await page.goto(`/j/${code}`);
  await page.getByRole('button', { name: 'Tap to join' }).click();
  return page;
}

function player(host: Page, slot: number) {
  return host.locator(`.player[data-slot="${slot}"]`);
}

test('a signed-out visit to the host page shows only sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in with GitHub' })).toHaveAttribute('href', '/auth/github/start');
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByText('Create room')).toHaveCount(0);
  const create = await page.request.post('/api/rooms', {
    data: { gameId: 'proszkowska-drift' },
    headers: { Origin: 'http://localhost:8799' },
  });
  expect(create.status()).toBe(401);
});

test('a signed-in host runs a room with two phones', async ({ browser }) => {
  const hostContext = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await hostContext.newPage();
  await host.goto('/');
  await expect(host.locator('.email')).toHaveText('dev-host@localhost');

  // Create a room: QR code and code are shown.
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{5}$/);
  await expect(host.locator('svg.qr')).toHaveAttribute('data-text', `http://localhost:8799/j/${code}`);
  await expect(host.locator('.player')).toHaveCount(4);

  // Two phones join.
  const first = await phone(browser, code);
  const second = await phone(browser, code);
  await expect(first.locator('.label')).toHaveText('P1');
  await expect(second.locator('.label')).toHaveText('P2');
  await expect(player(host, 1).locator('.player-status')).toHaveText('Connected');
  await expect(player(host, 2).locator('.player-status')).toHaveText('Connected');

  // Start: the test screen reports playing, and input from phone 1 reaches the host.
  await host.getByRole('button', { name: 'Start' }).click();
  await expect(host.locator('.phase')).toHaveText('Round running · round 1');
  await expect(first.locator('.phase')).toHaveText('Go!');
  await first.locator('[data-control="forward"]').hover();
  await first.mouse.down();
  await expect(host.locator('.test-inputs li[data-slot="1"] span')).toHaveText('forward');
  await first.mouse.up();
  await expect(host.locator('.test-inputs li[data-slot="1"] span')).toHaveText('—');

  // Kick phone 2.
  await player(host, 2).getByRole('button', { name: 'Kick' }).click();
  await expect(second.getByText('The host removed you from the room.')).toBeVisible();
  await expect(player(host, 2).locator('.player-status')).toHaveText('Open');

  // A reload resumes the same room; phone 1 keeps its slot.
  await host.reload();
  await expect(host.getByLabel('Room code')).toHaveText(code);
  await expect(player(host, 1).locator('.player-status')).toHaveText('Connected');
  await expect(host.locator('.phase')).toHaveText('Round running · round 1');

  // Reset, then change the game between rounds (one game: the room state refreshes).
  await host.getByRole('button', { name: 'Reset' }).click();
  await expect(host.locator('.phase')).toHaveText('Ready');
  await expect(first.locator('.phase')).toHaveText('Get ready');
  await host.locator('.game-switch select').selectOption('proszkowska-drift');
  await expect(host.locator('.game-switch select')).toBeEnabled();

  // End: phones see the end and the host is back in the lobby.
  await host.getByRole('button', { name: 'End room…' }).click();
  await host.getByRole('button', { name: 'End for everyone' }).click();
  await expect(host.getByText('The room has ended.')).toBeVisible();
  await expect(host.getByRole('button', { name: 'Create room' })).toBeVisible();
  await expect(first.getByText('The room has ended. Thanks for playing!')).toBeVisible();

  await hostContext.close();
});
