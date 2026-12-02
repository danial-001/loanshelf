// Capture the main screens in light and dark at desktop and phone widths for docs/qa/screens.
// Usage: BASE_URL=http://localhost:3000 RESET_SECRET=... node scripts/qa-screens.mjs
// It wipes the target first (equipment only), signs up a manager and a borrower, and books a kit.
import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const out = 'docs/qa/screens';
const password = 'qa-screens-password-42';
await mkdir(out, { recursive: true });

if (!process.env.RESET_SECRET) throw new Error('Set RESET_SECRET: the script resets the target.');
const reset = await fetch(`${base}/api/admin/reset`, {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.RESET_SECRET}` },
});
if (!reset.ok) throw new Error(`Reset failed: ${reset.status}`);

const browser = await chromium.launch();
async function session(theme, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript((t) => localStorage.setItem('loanshelf-theme', t), theme);
  return { context, page: await context.newPage() };
}
async function signUp(page, name, email) {
  await page.goto(`${base}/signup`);
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/signup'));
}
async function signIn(page, email) {
  await page.context().clearCookies();
  await page.goto(`${base}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
async function shot(page, name, full = false) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    for (const img of document.images) img.loading = 'eager';
    await Promise.all(
      [...document.images].map((i) =>
        i.complete ? null : new Promise((r) => (i.onload = i.onerror = r)),
      ),
    );
  });
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: full });
  console.log('saved', name);
}

const manager = 'manager@qa.test';
const borrower = 'borrower@qa.test';
{
  const first = await session('light', { width: 1440, height: 900 });
  await signUp(first.page, 'Lab Manager', manager);
  await signIn(first.page, manager);
  await first.context.clearCookies();
  await signUp(first.page, 'Sam Borrower', borrower);
  await first.context.close();
}

let code = '';
for (const theme of ['light', 'dark']) {
  const desktop = await session(theme, { width: 1440, height: 900 });
  const p = desktop.page;
  await signIn(p, borrower);
  await p.goto(`${base}/`);
  for (const name of ['Canon EOS 5D Mark II + 50mm', 'Gitzo 1541T tripod']) {
    const add = p.getByRole('button', { name: `Add ${name} to your kit` });
    if (await add.count()) await add.click();
  }
  await p.getByRole('region', { name: 'Your kit' }).waitFor();
  await shot(p, `browse-${theme}`);
  await p.goto(`${base}/models/canon-eos-5d-mk2`);
  await shot(p, `item-${theme}`);
  if (!code) {
    await p.goto(`${base}/`);
    await p
      .getByRole('region', { name: 'Your kit' })
      .getByRole('button', { name: 'Book both' })
      .click();
    await p.waitForURL(/\/bookings\/BK-/);
    code = p.url().match(/BK-[A-Z0-9]{5}/)[0];
  } else {
    await p.goto(`${base}/bookings/${code}`);
  }
  await shot(p, `booking-${theme}`);
  await signIn(p, manager);
  await p.goto(`${base}/desk?code=${code}`);
  await shot(p, `desk-${theme}`);
  await p.goto(`${base}/desk/people`);
  await shot(p, `people-${theme}`);
  await desktop.context.close();

  const phone = await session(theme, { width: 390, height: 844 });
  await signIn(phone.page, borrower);
  await shot(phone.page, `phone-browse-${theme}`);
  await signIn(phone.page, manager);
  await shot(phone.page, `phone-desk-${theme}`);
  await phone.context.close();
}
await browser.close();
