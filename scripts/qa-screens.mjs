// Capture the main screens in dark and light at desktop and phone widths for docs/qa/screens.
// Usage: BASE_URL=http://localhost:3000 node scripts/qa-screens.mjs   (resets demo data first if CRON_SECRET is set)
import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const out = 'docs/qa/screens';
await mkdir(out, { recursive: true });

if (process.env.CRON_SECRET) {
  const r = await fetch(`${base}/api/cron/reset-demo`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  if (!r.ok) throw new Error(`Reset failed: ${r.status}`);
}

const browser = await chromium.launch();
async function session(scheme, viewport) {
  const context = await browser.newContext({ colorScheme: scheme, viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  return { context, page };
}
async function signIn(page, who) {
  await page.goto(`${base}/login`);
  await page
    .getByRole('button', {
      name: who === 'Ayesha' ? 'Book gear as Ayesha' : 'Run the desk as Omar',
    })
    .click();
  await page.waitForURL(who === 'Ayesha' ? /\/(\?.*)?$/ : /\/desk/);
}
async function shot(page, name, full = false) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    // Load lazy images before capturing.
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

for (const scheme of ['dark', 'light']) {
  const desktop = await session(scheme, { width: 1440, height: 900 });
  const p = desktop.page;
  await signIn(p, 'Ayesha');
  await p.getByRole('button', { name: 'Add Canon EOS 5D Mark II + 50mm to your kit' }).click();
  await p.getByRole('button', { name: 'Add Gitzo 1541T tripod to your kit' }).click();
  await p.getByRole('region', { name: 'Your kit' }).waitFor();
  await shot(p, `browse-${scheme}`);
  await p.goto(`${base}/models/canon-eos-5d-mk2`);
  await shot(p, `item-${scheme}`);
  await p.goto(`${base}/`);
  await p
    .getByRole('region', { name: 'Your kit' })
    .getByRole('button', { name: 'Book both' })
    .click();
  await p.waitForURL(/\/bookings\/BK-/);
  await shot(p, `booking-${scheme}`);
  const code = p.url().match(/BK-[A-Z0-9]{5}/)[0];
  await signIn(p, 'Omar');
  await p.goto(`${base}/desk?code=${code}`);
  await shot(p, `desk-${scheme}`);
  await desktop.context.close();

  const phone = await session(scheme, { width: 390, height: 844 });
  await signIn(phone.page, 'Ayesha');
  await shot(phone.page, `phone-browse-${scheme}`);
  await phone.page.goto(`${base}/bookings/${code}`).catch(() => {});
  await signIn(phone.page, 'Omar');
  await shot(phone.page, `phone-desk-${scheme}`);
  await phone.context.close();
}
await browser.close();
