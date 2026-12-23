import { devices, expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { STORAGE_STATE } from './global-setup.ts';

const PHONE = devices['Pixel 7 landscape'];

/** Upper bound for a game to start; each test's own timeout has room for it. */
const GAME_READY_MS = 60_000;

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

/** The Create room button of one game on the game list. */
function createRoomButton(host: Page, game = 'Proszkowska Drift') {
  return host.locator('.game-row', { has: host.getByRole('heading', { name: game }) }).getByRole('button', { name: 'Create room' });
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
    __pdBash?: { stage(): string; fighterX(slot: number): number | null; grounded(slot: number): boolean | null };
    __pdRush?: { stage(): string; lane(slot: number): number | null };
    __pdDrift?: { phase(): string; carCount(): number; carPosition(slot: number): { x: number; y: number } | null };
  }
}

/**
 * Waits until the game's screen reports that it is ready. Software WebGL can
 * block the host page while a game starts, so the limit is generous (#143).
 */
async function gameReady<T>(host: Page, probe: () => T, ready: T): Promise<void> {
  await expect.poll(() => host.evaluate(probe), { timeout: GAME_READY_MS }).toEqual(ready);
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
  await expectFeedback(host, createRoomButton(host));

  await createRoomButton(host).click();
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

test('the Proszkowska Drift pad stacks forward above reverse on every phone size (#142)', async ({ browser }) => {
  const context = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await context.newPage();
  // Only the phone matters here: the test screen replaces the game's screen, as above.
  await host.route('**/host/assets/screen-*.js', (route) => route.abort());
  await host.goto('/');
  await createRoomButton(host).click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  const guest = await phone(browser, code);
  const box = async (id: string) => (await guest.locator(`[data-control="${id}"]`).boundingBox())!;
  await expect(guest.locator('[data-control="forward"]')).toBeVisible();

  // Join room went fullscreen, and a fullscreen window cannot be resized.
  await guest.evaluate(() => (document.fullscreenElement ? document.exitFullscreen() : undefined));
  // Small and large phones on their side, with and without browser bars.
  for (const [width, height] of [[640, 300], [667, 325], [863, 360], [932, 430]] as const) {
    await guest.setViewportSize({ width, height });
    const [left, right, forward, reverse] = [await box('left'), await box('right'), await box('forward'), await box('reverse')];
    const size = `${width}x${height}`;
    expect(forward.x, size).toBeCloseTo(reverse.x, 0);
    expect(forward.y + forward.height, size).toBeLessThan(reverse.y);
    expect(reverse.y + reverse.height, size).toBeLessThanOrEqual(height);
    expect(right.x + right.width, size).toBeLessThan(forward.x);
    for (const button of [forward, reverse]) {
      expect(button.width, size).toBeGreaterThanOrEqual(120);
      expect(button.height, size).toBeGreaterThanOrEqual(56);
    }
    expect(left.y, size).toBeCloseTo(right.y, 0);
    expect(left.x + left.width, size).toBeLessThan(right.x);
  }
  await context.close();
});

test('a signed-in host plays a full round of Proszkowska Drift with two phones', async ({ browser }) => {
  // Phaser renders in software WebGL on CI; a full round plus a reload needs more than the default.
  test.setTimeout(130_000);
  const hostContext = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await hostContext.newPage();
  // A five-second round (D-63), so the round ends on its own during the test.
  await host.goto('/?roundSeconds=5');
  await expect(host.locator('.email')).toHaveText('dev-host@localhost');

  // Create a room: QR code and code are shown, and the game's screen loads
  // behind the lobby (it is shown once a round starts, D-66).
  await createRoomButton(host).click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{5}$/);
  await expect(host.locator('svg.qr')).toHaveAttribute('data-text', `http://localhost:8799/j/${code}`);
  await expect(host.locator('.player')).toHaveCount(4);
  await expect(host.locator('.screen canvas')).toHaveCount(1);
  await expect(host.locator('.test-screen')).toHaveCount(0);
  await gameReady(host, () => window.__pdDrift?.carCount(), 4);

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

  // Picking the same game again only refreshes the room state.
  await host.locator('.game-switch select').selectOption('proszkowska-drift');
  await expect(host.locator('.game-switch select')).toBeEnabled();

  // End: phones see the end and the host is back in the lobby.
  await host.getByRole('button', { name: 'End room…' }).click();
  await host.getByRole('button', { name: 'End for everyone' }).click();
  await expect(host.getByText('The room has ended.')).toBeVisible();
  await expect(createRoomButton(host)).toBeVisible();
  await expect(first.getByText('The room has ended. Thanks for playing!')).toBeVisible();

  await hostContext.close();
});

/** Drags the pad's stick to one side, holds it while `check` runs, and lets go. */
async function holdStick(page: Page, { dx, dy = 0 }: { dx: number; dy?: number }, check: () => Promise<void>): Promise<void> {
  const box = (await page.locator('[data-control="stick"]').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 3 });
  await check();
  await page.mouse.up();
}

test('switching the game between rounds swaps the pad, and two phones fight in Super Bash Folds', async ({ browser }) => {
  // Loads two games and a pair of fighters, drawn in software on CI.
  test.setTimeout(160_000);
  const hostContext = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await hostContext.newPage();
  await host.goto('/');
  await createRoomButton(host).click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  const first = await phone(browser, code, 'Ana');
  const second = await phone(browser, code);
  const picker = host.locator('.game-switch select');
  for (const page of [first, second]) {
    await expect(page.locator('[data-control="forward"]')).toBeVisible();
  }

  // Drift's layout pad is replaced by the game's own pad, without a reload.
  await picker.selectOption('super-bash-folds');
  for (const page of [first, second]) {
    await expect(page.locator('.sbf-pad')).toBeVisible();
    await expect(page.locator('[data-control="forward"]')).toHaveCount(0);
  }
  // The pad is held sideways, stick on the left and buttons on the right; upright, the phone asks to be turned.
  const stick = (await first.locator('[data-control="stick"]').boundingBox())!;
  for (const button of await first.locator('.sbf-button').all()) {
    expect((await button.boundingBox())!.x).toBeGreaterThanOrEqual(stick.x + stick.width);
  }
  // The four buttons form a gamepad diamond (D-73).
  const middle = async (id: string) => {
    const box = (await first.locator(`[data-control="${id}"]`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const [grab, attack, special, shield] = [await middle('grab'), await middle('attack'), await middle('special'), await middle('shield')];
  expect(grab.x).toBeCloseTo(special.x, 0);
  expect(attack.y).toBeCloseTo(shield.y, 0);
  expect(shield.x).toBeLessThan(grab.x);
  expect(attack.x).toBeGreaterThan(grab.x);
  expect(grab.y).toBeLessThan(attack.y);
  expect(special.y).toBeGreaterThan(attack.y);
  const { width, height } = first.viewportSize()!;
  // A fullscreen page cannot be resized.
  await first.evaluate(() => document.exitFullscreen());
  await first.setViewportSize({ width: height, height: width });
  await expect(first.getByText('Turn your phone to landscape')).toBeVisible();
  await first.setViewportSize({ width, height });
  await expect(first.getByText('Turn your phone to landscape')).toBeHidden();
  await expect(host.locator('.player')).toHaveCount(2);
  await gameReady(host, () => window.__pdBash?.stage(), 'idle');

  // The round opens with the fighter select: P1 moves one to the right, onto P2's fighter.
  await host.getByRole('button', { name: 'Start round' }).click();
  await expect(host.getByRole('heading', { name: 'Pick your fighter' })).toBeVisible();
  await expect(first.locator('.sbf-pad-status')).toHaveText('Pick your fighter, then press Attack');
  await holdStick(first, { dx: 60 }, () => expect(host.locator('.sbf-card').nth(1).locator('.sbf-tag-1')).toHaveText('Ana'));
  await first.locator('[data-control="attack"]').click();
  await expect(first.locator('.sbf-pad-status')).toHaveText(/^Locked in: /);
  await second.locator('[data-control="attack"]').click();
  await expect(second.locator('.sbf-pad-status')).toHaveText('That fighter is taken');
  await holdStick(second, { dx: 60 }, () => expect(host.locator('.sbf-card').nth(2).locator('.sbf-tag-2')).toBeVisible());
  await second.locator('[data-control="attack"]').click();

  // The fight: P1's phone moves P1's fighter only.
  await expect.poll(() => host.evaluate(() => window.__pdBash?.stage()), { timeout: 40_000 }).toBe('fight');
  await expect(first.locator('.sbf-pad-status')).toHaveText(/: 3 lives left$/);
  const start = await host.evaluate(() => window.__pdBash!.fighterX(1)!);
  await holdStick(first, { dx: -60 }, () =>
    expect.poll(() => host.evaluate(() => window.__pdBash!.fighterX(1)!), { timeout: 20_000 }).toBeLessThan(start - 20),
  );
  // Pushing the stick up jumps.
  await host.waitForFunction(() => window.__pdBash!.grounded(1) === true);
  await holdStick(first, { dx: 0, dy: -80 }, async () => {
    await host.waitForFunction(() => window.__pdBash!.grounded(1) === false, undefined, { timeout: 20_000 });
  });

  // A phone that reloads mid-round gets its seat, the same pad, and its status back.
  await second.reload();
  await second.getByRole('button', { name: 'Join room' }).click();
  await expect(second.locator('.sbf-pad-status')).toHaveText(/lives? left$/);

  // Back to the first game: the pad is swapped again.
  await host.getByRole('button', { name: 'Reset' }).click();
  await picker.selectOption('proszkowska-drift');
  await expect(first.locator('[data-control="forward"]')).toBeVisible();
  await expect(first.locator('.sbf-pad')).toHaveCount(0);
  await expect.poll(() => host.evaluate(() => window.__pdBash === undefined)).toBe(true);

  await hostContext.close();
});

test('players move up when P1 is gone, so a two-player game can start (#138)', async ({ browser }) => {
  test.setTimeout(130_000);
  const hostContext = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await hostContext.newPage();
  await host.goto('/');
  await createRoomButton(host).click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  await gameReady(host, () => window.__pdDrift?.carCount(), 4);
  const ana = await phone(browser, code, 'Ana');
  await expect(player(host, 1).locator('.player-name')).toHaveText('Ana');
  const bea = await phone(browser, code, 'Bea');
  await expect(player(host, 2).locator('.player-name')).toHaveText('Bea');
  const cyd = await phone(browser, code, 'Cyd');
  await expect(player(host, 3).locator('.player-name')).toHaveText('Cyd');

  // Three connected players do not fit.
  const picker = host.locator('.game-switch select');
  await picker.selectOption('army-rush');
  await expect(host.getByText('3 players are connected, but this game takes at most 2.')).toBeVisible();
  await expect(picker).toHaveValue('proszkowska-drift');

  // P1 closes the page; the other two take slots 1 and 2 of the new game.
  await ana.close();
  await expect(player(host, 1).locator('.player-status')).toHaveText('Disconnected');
  await picker.selectOption('army-rush');
  await expect(host.locator('.player')).toHaveCount(2);
  await expect(player(host, 1).locator('.player-name')).toHaveText('Bea');
  await expect(player(host, 2).locator('.player-name')).toHaveText('Cyd');
  await expect(bea.locator('.label')).toHaveText('P1');
  await expect(cyd.locator('.label')).toHaveText('P2');
  await gameReady(host, () => window.__pdRush?.stage(), 'idle');

  // Both really play: each phone moves its own army.
  await host.getByRole('button', { name: 'Start round' }).click();
  await expect(host.locator('.rush-plate-1')).toContainText('Bea');
  await expect(bea.locator('.status')).toHaveText('Run 1: get ready');
  const lanes = () => host.evaluate(() => [window.__pdRush!.lane(1), window.__pdRush!.lane(2)]);
  await bea.locator('[data-control="left"]').hover();
  await bea.mouse.down();
  await expect.poll(lanes).toEqual([0, 1]);
  await cyd.locator('[data-control="right"]').hover();
  await cyd.mouse.down();
  await expect.poll(lanes).toEqual([0, 2]);
  await bea.mouse.up();
  await cyd.mouse.up();

  // Back in the lobby, removing P1 moves the last player up.
  await host.getByRole('button', { name: 'Reset' }).click();
  await player(host, 1).getByRole('button', { name: 'Remove P1' }).click();
  await expect(bea.getByText('The host removed you from the room.')).toBeVisible();
  await expect(player(host, 1).locator('.player-name')).toHaveText('Cyd');
  await expect(cyd.locator('.label')).toHaveText('P1');

  await hostContext.close();
});

test('two phones play Army Rush to a winner', async ({ browser }) => {
  // Up to three runs of 15 seconds each, drawn in software on CI.
  test.setTimeout(160_000);
  const hostContext = await browser.newContext({ storageState: STORAGE_STATE });
  const host = await hostContext.newPage();
  await host.goto('/?roundSeconds=5');
  await createRoomButton(host, 'Army Rush').click();
  const code = (await host.getByLabel('Room code').textContent())!.trim();
  await expect(host.locator('.player')).toHaveCount(2);
  const first = await phone(browser, code, 'Ana');
  const second = await phone(browser, code);
  await expect(player(host, 2).locator('.player-status')).toHaveText('Connected');
  await gameReady(host, () => window.__pdRush?.stage(), 'idle');

  await host.getByRole('button', { name: 'Start round' }).click();
  await expect(first.locator('.status')).toHaveText('Run 1: get ready');
  await expect(host.locator('.rush-plate-1')).toContainText('Ana');

  // One press moves only that player's army, and by one lane however long it is held.
  const lanes = () => host.evaluate(() => [window.__pdRush!.lane(1), window.__pdRush!.lane(2)]);
  expect(await lanes()).toEqual([1, 1]);
  await first.locator('[data-control="left"]').hover();
  await first.mouse.down();
  await expect.poll(lanes).toEqual([0, 1]);
  await second.locator('[data-control="right"]').hover();
  await second.mouse.down();
  await expect.poll(lanes).toEqual([0, 2]);
  await first.mouse.up();
  await second.mouse.up();
  await expect(first.locator('.status')).toHaveText(/^\d+ soldiers?$/, { timeout: 10_000 });

  // The best of three always has one winner and one loser.
  await expect(host.locator('.phase')).toHaveText('Round 1 results', { timeout: 75_000 });
  await expect(host.locator('.rush-results-title')).toHaveText(/^(Ana|P2) wins!$/);
  const texts = await Promise.all([first, second].map((page) => page.locator('.status').textContent()));
  expect(texts.filter((text) => /^You win! 2–[01]$/.test(text ?? ''))).toHaveLength(1);
  expect(texts.filter((text) => /^You lose [01]–2$/.test(text ?? ''))).toHaveLength(1);

  await hostContext.close();
});
