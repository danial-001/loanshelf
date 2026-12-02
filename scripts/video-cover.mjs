// Makes the LinkedIn video cover with CoverLab (project 01): the Project card template
// at 16:9 with a real LoanShelf screenshot in a browser frame, exported at 2x.
// Usage: node scripts/video-cover.mjs [screenshot] [coverlabUrl]
import { chromium } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';

const shot = process.argv[2] ?? 'docs/guide/shots/browse.png';
const base = process.argv[3] ?? 'https://coverlab-danialwajahat.vercel.app';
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
await page.getByRole('button', { name: 'Use Project card' }).click();
await page.getByLabel('Design name').fill('LoanShelf video cover');
const fields = {
  eyebrow: '50 Projects Challenge',
  number: '03/50',
  title: 'LoanShelf',
  subtitle: 'Lab equipment booking that can never double-book.',
  tags: 'Next.js, PostgreSQL, Prisma',
  author: 'Danial Wajahat',
};
for (const [k, v] of Object.entries(fields)) await page.locator(`#field-${k}`).fill(v);
await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
await page.getByRole('button', { name: /^Light version:/ }).click();
await page.getByRole('radio', { name: 'Browser frame', exact: true }).click();
await page.getByRole('tab', { name: 'Assets', exact: true }).click();
await page.getByTestId('image-input').setInputFiles(shot);
await page.getByTestId('card-preview').locator('image').first().waitFor();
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
copyFileSync(await download.path(), 'docs/launch/loanshelf-video-cover@2x.png');
console.log(
  'exported',
  download.suggestedFilename(),
  '| status:',
  await page.getByTestId('fit-status').textContent(),
);
await browser.close();
