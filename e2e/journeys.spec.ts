import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  MANAGER,
  createManager,
  farWindow,
  resetInventory,
  signIn,
  signUpBorrower,
} from './helpers';

test.beforeEach(async ({ request, browser }) => {
  await resetInventory(request);
  await createManager(browser);
});

test('a borrower books a two-item kit and gets a pickup pass', async ({ page }) => {
  await signUpBorrower(page);
  await expect(page.getByRole('heading', { name: 'Equipment' })).toBeVisible();
  await page.getByRole('button', { name: 'Add Canon EOS 5D Mark II + 50mm to your kit' }).click();
  await page.getByRole('button', { name: 'Add Gitzo 1541T tripod to your kit' }).click();
  const tray = page.getByRole('region', { name: 'Your kit' });
  await expect(tray).toContainText('2 items');
  await tray.getByRole('button', { name: 'Book both' }).click();
  await page.waitForURL(/\/bookings\/BK-[A-Z0-9]{5}/);
  await expect(
    page.getByRole('status').filter({ hasText: 'All 2 items are held for you' }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /QR code for booking BK-/ })).toBeVisible();
  await page.getByRole('link', { name: /My bookings/ }).click();
  await expect(page.getByText('Canon EOS 5D Mark II + 50mm + Gitzo 1541T tripod')).toBeVisible();
});

test('two people race for the last unit: one pass, one conflict with choices', async ({
  browser,
}) => {
  const { from, to } = farWindow();
  const a = await browser.newContext(),
    b = await browser.newContext();
  const pa = await a.newPage(),
    pb = await b.newPage();
  await signUpBorrower(pa, 'First Racer');
  await signUpBorrower(pb, 'Second Racer');
  for (const p of [pa, pb]) {
    await p.goto(`/?${new URLSearchParams({ from, to })}`);
    // The Blue Yeti has exactly one unit.
    await p.getByRole('button', { name: 'Add Blue Yeti microphone to your kit' }).click();
    await expect(p.getByRole('region', { name: 'Your kit' })).toContainText('1 item');
  }
  await Promise.all(
    [pa, pb].map((p) =>
      p.getByRole('region', { name: 'Your kit' }).getByRole('button', { name: 'Book it' }).click(),
    ),
  );
  const outcomes = await Promise.all(
    [pa, pb].map(async (p) => {
      const dialog = p.getByRole('alertdialog');
      const booked = p
        .waitForURL(/\/bookings\/BK-/, { timeout: 20_000 })
        .then(() => 'booked' as const);
      const refused = dialog.waitFor({ timeout: 20_000 }).then(() => 'refused' as const);
      return Promise.race([booked, refused]);
    }),
  );
  expect([...outcomes].sort()).toEqual(['booked', 'refused']);
  const loser = outcomes[0] === 'refused' ? pa : pb;
  const dialog = loser.getByRole('alertdialog');
  await expect(dialog).toContainText('Blue Yeti microphone was just booked by someone else');
  await expect(dialog.getByRole('link', { name: /Move to/ })).toBeVisible();
  await a.close();
  await b.close();
});

test('the lab manager hands over a kit, then checks an item in as damaged', async ({
  page,
  browser,
}) => {
  const { from, to } = farWindow(30);
  const context = await browser.newContext();
  const borrower = await context.newPage();
  await signUpBorrower(borrower, 'Kit Borrower');
  await borrower.goto(`/?${new URLSearchParams({ from, to })}`);
  await borrower.getByRole('button', { name: 'Add Zoom H1 recorder to your kit' }).click();
  await borrower
    .getByRole('region', { name: 'Your kit' })
    .getByRole('button', { name: 'Book it' })
    .click();
  await borrower.waitForURL(/\/bookings\/BK-/);
  const code = new URL(borrower.url()).pathname.split('/').pop()!;
  await context.close();

  await signIn(page, MANAGER.email);
  await expect(page.getByRole('list', { name: 'The lab right now' })).toContainText(
    'Pickups today',
  );
  await page.goto(`/p/${code}`);
  await expect(page).toHaveURL(
    (url) => url.pathname === '/desk' && url.searchParams.get('code') === code,
  );
  const card = page.locator('.unit-card').first();
  const tag = (await card.locator('.keytag').first().innerText()).trim();
  await card.getByRole('button', { name: `Hand over ${tag}` }).click();
  await expect(page.getByText(`${tag} handed over.`).first()).toBeVisible();
  const back = page.locator('.unit-card', {
    has: page.getByRole('button', { name: `Check in ${tag}` }),
  });
  await back.getByRole('radio', { name: /Damaged/ }).click();
  await back.getByLabel('Notes (optional)').fill('Dropped at the shoot.');
  await back.getByRole('button', { name: `Check in ${tag}` }).click();
  await expect(page.getByText(`${tag} checked in and sent for repair.`).first()).toBeVisible();
  // The desk re-renders this booking after the action; once the unit's check-in card is gone,
  // that client navigation has finished and it is safe to leave the page.
  await expect(back).toHaveCount(0);
  await page.goto(`/items/${tag}`);
  const history = page.getByRole('list').filter({ hasText: 'Sent for repair' });
  await expect(history).toContainText('Dropped at the shoot.');
  await expect(history).toContainText('Damaged');
});

test('a borrower cannot open the desk, and a QR label opens the item', async ({ page }) => {
  await signUpBorrower(page);
  await page.goto('/desk');
  await expect(page).toHaveURL(/notice=manager-only/);
  await expect(page.getByText('The desk is for lab managers.').first()).toBeVisible();
  await page.goto('/s/LS-0001');
  await expect(page).toHaveURL(/\/models\/canon-eos-5d-mk2\?unit=LS-0001/);
});

test('booking works with the keyboard alone', async ({ page }) => {
  const { from, to } = farWindow(25);
  await signUpBorrower(page);
  await page.goto(`/?${new URLSearchParams({ from, to })}`);
  const focusOn = async (name: RegExp, max = 120) => {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(
        () =>
          document.activeElement?.getAttribute('aria-label') ??
          document.activeElement?.textContent ??
          '',
      );
      if (name.test(label)) return;
    }
    throw new Error(`Could not reach ${name} with Tab`);
  };
  await focusOn(/^Add Canon EOS 7D to your kit$/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Your kit' })).toContainText('1 item');
  await focusOn(/^Book it$/, 200);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/bookings\/BK-/);
});

test('main screens have no serious accessibility violations', async ({ page }) => {
  const check = async (path: string) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const serious = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(serious.map((v) => `${path}: ${v.id} (${v.nodes.length})`)).toEqual([]);
  };
  await check('/login');
  await check('/signup');
  await signUpBorrower(page);
  await check('/');
  await check('/models/zoom-h1');
  await check('/me');
  await page.context().clearCookies();
  await signIn(page, MANAGER.email);
  await check('/desk');
  await check('/desk/people');
});

test('public API and health respond with the documented shapes', async ({ request }) => {
  const health = await request.get('/api/health');
  expect(health.ok()).toBeTruthy();
  const items = await request.get('/api/v1/items?category=audio');
  expect(items.ok()).toBeTruthy();
  const body = await items.json();
  expect(body.total).toBeGreaterThan(0);
  expect(body.items[0]).toMatchObject({
    assetTag: expect.stringMatching(/^LS-\d{4}$/),
    category: 'audio',
  });
  const bad = await request.get('/api/v1/items?nope=1');
  expect(bad.status()).toBe(400);
});
