import { devices, expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { STORAGE_STATE } from './global-setup.ts';

const PHONE = devices['Pixel 7 landscape'];

async function phone(browser: Browser, code: string, name?: string): Promise<Page> {
  const context = await browser.newContext({ ...PHONE });
  const page = await context.newPage();
  await page.goto(`/j/${code}`);
  if (name !== undefined) {
    await page.getByLabel('Your name (optional)').fill(name);
  }
  await page.getByRole('button', { name: 'Join room' }).click();
  return page;
}

function player(host: Page, slot: number) {
  return host.locator(`.player[data-slot="${slot}"]`);
}

/** A car's position from the game's read-only test view (D-63). */
function carPosition(host: Page, slot: number) {
  return host.evaluate((which) => window.__pdDrift?.carPosition(which) ?? null, slot);
}

declare global {
  interface Window {
    __pdDrift?: { phase(): string; carCount(): number; carPosition(slot: number): { x: number; y: number } | null };
  }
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

/** What a control looks like at rest, under the pointer, and while pressed. The press is let go elsewhere, so nothing is activated. */
async function looks(page: Page, control: Locator): Promise<string[]> {
  const look = async () => {
    // Let the colour transition finish.
    await control.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
    return control.evaluate((element) => {
      const { backgroundColor, color } = getComputedStyle(element);
      return `${backgroundColor} ${color}`;
    });
  };
  await page.mouse.move(0, 0);
  const rest = await look();
  await control.hover();
  const hover = await look();
  await page.mouse.down();
  const press = await look();
  await page.mouse.move(0, 0);
  await page.mouse.up();
  return [rest, hover, press];
}

async function expectFeedback(page: Page, control: Locator) {
  expect(new Set(await looks(page, control)).size, `${control} at rest, hovered, and pressed`).toBe(3);
}

test('host controls look different when hovered and when pressed', async ({ browser }) => {
  const signedOut = await browser.newPage();
  await signedOut.goto('/');
  await expectFeedback(signedOut, signedOut.getByRole('link', { name: 'Sign in with GitHub' }));
  await signedOut.close();

  const context = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await context.newPage();
  // Without the game's screen the room falls back to the test screen: software WebGL would only slow this test down.
  await host.route('**/host/assets/screen-*.js', (route) => route.abort());
  await host.goto('/');
  await expectFeedback(host, host.locator('.account-menu summary'));
  await host.locator('.account-menu summary').click();
  await expectFeedback(host, host.getByRole('button', { name: 'Sign out' }));
  await expectFeedback(host, host.getByRole('button', { name: 'Delete account…' }));
  await host.locator('.account-menu summary').click();
  await expectFeedback(host, host.getByRole('button', { name: 'Create room' }));

  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  const guest = await phone(browser, code);
  await expect(player(host, 1).locator('.player-status')).toHaveText('Connected');
  for (const name of ['Fullscreen', 'End room…', 'Sign out', 'Remove P1', 'Start round']) {
    await expectFeedback(host, host.getByRole('button', { name }));
  }
  // The open list would swallow the press, so the game picker is checked on hover only.
  const picker = host.locator('.game-switch select');
  await host.mouse.move(0, 0);
  const rest = await picker.evaluate((element) => getComputedStyle(element).backgroundColor);
  await picker.hover();
  await expect(picker).not.toHaveCSS('background-color', rest);

  await host.getByRole('button', { name: 'End room…' }).click();
  await expectFeedback(host, host.getByRole('button', { name: 'End for everyone' }));
  await host.getByRole('button', { name: 'End for everyone' }).click();
  await expect(guest.getByText('The room has ended. Thanks for playing!')).toBeVisible();
  await context.close();
});

test('a signed-in host plays a full round of Proszkowska Drift with two phones', async ({ browser }) => {
  // Phaser renders in software WebGL on CI; a full round plus a reload needs more than the default.
  test.setTimeout(90_000);
  const hostContext = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await hostContext.newPage();
  // A five-second round (D-63), so the round ends on its own during the test.
  await host.goto('/?roundSeconds=5');
  await expect(host.locator('.email')).toHaveText('dev-host@localhost');

  // Create a room: QR code and code are shown, and the game's screen loads
  // behind the lobby (it is shown once a round starts, D-66).
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{5}$/);
  await expect(host.locator('svg.qr')).toHaveAttribute('data-text', `http://localhost:8799/j/${code}`);
  await expect(host.locator('.player')).toHaveCount(4);
  await expect(host.locator('.screen canvas')).toHaveCount(1);
  await expect(host.locator('.test-screen')).toHaveCount(0);
  // The Phaser chunk loads on first use, which can take a while on a cold dev server.
  await expect.poll(() => host.evaluate(() => window.__pdDrift?.carCount()), { timeout: 20_000 }).toBe(4);

  // Two phones join, the first with a name (D-65).
  const first = await phone(browser, code, 'Ana');
  const second = await phone(browser, code);
  await expect(first.locator('.label')).toHaveText('P1');
  await expect(second.locator('.label')).toHaveText('P2');
  await expect(first.locator('.player-name')).toHaveText('Ana');
  await expect(player(host, 1).locator('.player-name')).toHaveText('Ana');
  await expect(player(host, 2).locator('.player-label')).toHaveText('P2');
  await expect(player(host, 2).locator('.player-name')).toHaveCount(0);
  await expect(player(host, 1).locator('.player-status')).toHaveText('Connected');
  await expect(player(host, 2).locator('.player-status')).toHaveText('Connected');

  // Start: the game reports playing and tells each phone its spot.
  // Start from the keyboard: the game screen must not swallow Space on the host page.
  const parked = await carPosition(host, 1);
  await host.getByRole('button', { name: 'Start round' }).focus();
  await host.keyboard.press('Space');
  await expect(host.locator('.phase')).toHaveText('Round 1 running');
  await expect(host.locator('.screen canvas')).toBeVisible();
  await expect(first.locator('.phase')).toHaveText('Go!');
  await expect(first.locator('.status')).toHaveText(/^Park in \S+$/);
  await expect(second.locator('.status')).toHaveText(/^Park in \S+$/);

  // Holding forward on phone 1 drives car 1.
  await first.locator('[data-control="forward"]').hover();
  await first.mouse.down();
  await expect.poll(async () => JSON.stringify(await carPosition(host, 1))).not.toBe(JSON.stringify(parked));
  await first.mouse.up();

  // The round expires: the host shows the results and each phone its rank.
  await expect(host.locator('.phase')).toHaveText('Round 1 results', { timeout: 15_000 });
  await expect(first.locator('.phase')).toHaveText('Round over');
  await expect(first.locator('.status')).toHaveText(/^(1st|2nd) · \d+ pts$/);
  await expect(second.locator('.status')).toHaveText(/^(1st|2nd) · \d+ pts$/);

  // A second round starts from the results; kick phone 2 during it.
  await host.getByRole('button', { name: 'Start round' }).click();
  await expect(host.locator('.phase')).toHaveText('Round 2 running');
  await player(host, 2).getByRole('button', { name: 'Remove P2' }).click();
  await expect(second.getByText('The host removed you from the room.')).toBeVisible();
  await expect(player(host, 2).locator('.player-status')).toHaveText('Open');

  // A reload resumes the same room; phone 1 keeps its slot. The round lived in
  // the old page, so the game puts the room back to ready (D-63).
  await host.reload();
  await expect(host.getByLabel('Room code')).toHaveText(code);
  await expect(player(host, 1).locator('.player-status')).toHaveText('Connected');
  await expect(player(host, 1).locator('.player-name')).toHaveText('Ana');
  await expect(host.locator('.phase')).toHaveText('Ready for the next round');
  await expect(first.locator('.phase')).toHaveText('Get ready');
  await expect(first.locator('.status')).toHaveText('');

  // Change the game between rounds (one game: the room state refreshes).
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
