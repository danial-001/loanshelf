// Makes the LinkedIn video cover with CoverLab (project 01): the "Glow headline"
// template (dark, soft glow, yellow accent) at 16:9, exported at 2x from the live app.
// Usage: node scripts/video-cover.mjs [coverlabUrl]
import { chromium } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'https://coverlab-danialwajahat.vercel.app';
mkdirSync('docs/launch', { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  acceptDownloads: true,
});
await ctx.addInitScript(() => localStorage.setItem('coverlab.hintDismissed', '1'));
const page = await ctx.newPage();
await page.goto(base);
await page.getByTestId('fit-status').waitFor();
await page.getByRole('tab', { name: 'Templates', exact: true }).click();
await page.getByRole('button', { name: 'Use Glow headline' }).click();
await page.getByRole('tab', { name: 'Content', exact: true }).click();
const fields = {
  eyebrow: '50 Projects Challenge  |  02/50',
  title: 'LoanShelf: lab gear that can never be double-booked',
  subtitle: 'Book by date, collect with a QR pass. Postgres refuses the overlap.',
  author: 'Danial Wajahat',
};
for (const [k, v] of Object.entries(fields)) await page.locator(`#field-${k}`).fill(v);
await page.locator('main').click({ position: { x: 4, y: 4 } });
await page.keyboard.press('4'); // 16:9
await page
  .getByTestId('fit-status')
  .filter({ hasText: 'All text fits' })
  .waitFor({ timeout: 15000 });
await page.getByRole('button', { name: 'Export', exact: true }).click();
const dialog = page.getByRole('dialog', { name: 'Export' });
await dialog.getByRole('radio', { name: '2×' }).click();
const [download] = await Promise.all([
  page.waitForEvent('download'),
  dialog.getByRole('button', { name: 'Download PNG' }).click(),
]);
copyFileSync(await download.path(), 'docs/launch/cover-options/glow-headline@2x.png');
console.log(
  'exported',
  download.suggestedFilename(),
  '| status:',
  await page.getByTestId('fit-status').textContent(),
);
await browser.close();
