// Stage a realistic lab day through the real UI, then capture screens for the guide and launch pack.
// Usage: BASE_URL=http://localhost:3600 RESET_SECRET=... node scripts/guide-shots.mjs [outDir]
// WARNING: it resets the target first (deletes every account and booking). Never point it at a lab in use.
import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:3600';
const out = process.argv[2] ?? 'docs/guide/shots';
const password = 'guide-shots-password-42';
await mkdir(out, { recursive: true });

const people = {
  isabel: { name: 'Isabel Moreno', email: 'isabel.moreno@lab.example' },
  john: { name: 'John Doe', email: 'john.doe@lab.example' },
  aisha: { name: 'Aisha Khan', email: 'aisha.khan@lab.example' },
  liam: { name: 'Liam Chen', email: 'liam.chen@lab.example' },
  sara: { name: 'Sara Ahmed', email: 'sara.ahmed@lab.example' },
};

if (!process.env.RESET_SECRET) throw new Error('Set RESET_SECRET.');
const reset = await fetch(`${base}/api/admin/reset`, {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.RESET_SECRET}` },
});
if (!reset.ok) throw new Error(`Reset failed: ${reset.status}`);

/** "YYYY-MM-DDTHH:mm" in the lab's time zone, rounded up to 5 minutes. */
function labLocal(msFromNow) {
  const t = new Date(Math.ceil((Date.now() + msFromNow) / 300000) * 300000);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: process.env.LAB_TIMEZONE ?? 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(t)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const H = 3600000;

const browser = await chromium.launch();
async function open(theme = 'light', viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await context.addInitScript((t) => localStorage.setItem('loanshelf-theme', t), theme);
  return { context, page: await context.newPage() };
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
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: full });
  console.log('saved', name);
}
async function signUp(page, who) {
  await page.goto(`${base}/signup`);
  await page.getByLabel('Full name').fill(who.name);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/signup'));
}
async function signIn(page, who) {
  await page.context().clearCookies();
  await page.goto(`${base}/login`);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
async function addToKit(page, names, from, to) {
  await page.goto(from ? `${base}/?${new URLSearchParams({ from, to })}` : `${base}/`);
  for (const name of names) {
    await page.getByRole('button', { name: `Add ${name} to your kit` }).click();
    await page.getByRole('button', { name: `Remove ${name} from your kit` }).waitFor();
  }
}
async function book(page) {
  await page
    .getByRole('region', { name: 'Your kit' })
    .getByRole('button', { name: /^Book/ })
    .click();
  await page.waitForURL(/\/bookings\/BK-/);
  return page.url().match(/BK-[A-Z0-9]{5}/)[0];
}
async function handOverAll(page, code) {
  await page.goto(`${base}/desk?code=${code}`);
  await page.getByRole('heading', { name: /is picking up/ }).waitFor();
  const tags = [];
  for (;;) {
    const button = page.getByRole('button', { name: /^Hand over LS-\d{4}$/ }).first();
    if (!(await button.count())) break;
    const tag = (await button.innerText()).replace('Hand over ', '').trim();
    await button.click();
    await page.getByText(`${tag} handed over.`).first().waitFor();
    tags.push(tag);
    await page.goto(`${base}/desk?code=${code}`);
    await page.waitForLoadState('networkidle');
  }
  console.log('handed over', code, tags.join(' '));
  return tags;
}

// 1. The first person to sign up runs the lab.
const first = await open();
await first.page.goto(`${base}/signup`);
await shot(first.page, 'signup-first');
await signUp(first.page, people.isabel);
await first.context.close();

// 2. Borrowers sign up and book.
const codes = {};
for (const [key, kit, from, to] of [
  ['aisha', ['Zoom H1 recorder', 'Sony ECM-MS907'], labLocal(10 * 60000), labLocal(50 * H)],
  ['sara', ['Canon Speedlite 188A'], labLocal(10 * 60000), labLocal(26 * H)],
  ['liam', ['Sony α700', 'Canon EF 100mm f/2.8L Macro'], labLocal(2 * H), labLocal(74 * H)],
]) {
  const s = await open();
  await signUp(s.page, people[key]);
  await addToKit(s.page, kit, from, to);
  codes[key] = await book(s.page);
  await s.context.close();
}

// 3. John books a weekend kit: browse, item page, pass, my bookings.
const john = await open();
await signUp(john.page, people.john);
await addToKit(john.page, ['Canon EOS 5D Mark II + 50mm', 'Gitzo 1541T tripod']);
await john.page.evaluate(() => window.scrollTo(0, 0));
await shot(john.page, 'browse');
await john.page.goto(`${base}/models/canon-eos-5d-mk2`);
await shot(john.page, 'item');
await john.page.goto(`${base}/`);
codes.john = await book(john.page);
await john.page.waitForTimeout(6500);
await shot(john.page, 'pass');
await john.page.goto(`${base}/me`);
await shot(john.page, 'my-bookings');
await john.context.close();

// 4. Isabel at the desk: hand over, a damaged return, today's view, the next handover.
const desk = await open();
await signIn(desk.page, people.isabel);
await handOverAll(desk.page, codes.aisha);
const [flash] = await handOverAll(desk.page, codes.sara);
await desk.page.goto(`${base}/desk?tag=${flash}`);
const back = desk.page.locator('form', {
  has: desk.page.getByRole('button', { name: `Check in ${flash}` }),
});
await back.getByRole('radio', { name: /Damaged/ }).click();
await back.getByLabel('Notes (optional)').fill('Flash tube cracked; fires only every few tries.');
await shot(desk.page, 'desk-checkin');
await back.getByRole('button', { name: `Check in ${flash}` }).click();
await desk.page.getByText(`${flash} checked in and sent for repair.`).first().waitFor();
await desk.page.goto(`${base}/desk`);
await shot(desk.page, 'desk-today');
await desk.page.goto(`${base}/desk?code=${codes.liam}`);
await shot(desk.page, 'desk-handover');
await desk.page.goto(`${base}/items/${flash}`);
await shot(desk.page, 'history');
await desk.page.goto(`${base}/desk/people`);
await shot(desk.page, 'people');
await desk.page.goto(`${base}/desk/labels`);
await shot(desk.page, 'labels');
await desk.page.goto(`${base}/`);
await shot(desk.page, 'inventory');
await desk.context.close();

// 5. Dark theme and phone.
const dark = await open('dark');
await signIn(dark.page, people.john);
await shot(dark.page, 'browse-dark');
await signIn(dark.page, people.isabel);
await dark.page.goto(`${base}/desk`);
await shot(dark.page, 'desk-dark');
await dark.context.close();

const phone = await open('light', { width: 390, height: 844 });
await signIn(phone.page, people.john);
await shot(phone.page, 'phone-browse');
await phone.page.goto(`${base}/bookings/${codes.john}`);
await shot(phone.page, 'phone-pass');
await phone.context.close();

await browser.close();
console.log(JSON.stringify(codes));
