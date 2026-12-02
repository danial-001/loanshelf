// Captioned feature tour of the real app for the launch post, recorded at 1080p60.
// Frames come from Chrome's screencast (one per visual change, with timestamps) and
// ffmpeg rebuilds exact timing at 60 fps. The cursor and captions are overlays.
//
// Usage: BASE_URL=http://localhost:3800 RESET_SECRET=... node scripts/demo-video.mjs [light|dark] [out.mp4]
// WARNING: it resets the target first (deletes every account and booking). Use a local build.
import 'dotenv/config';
import { chromium } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const base = process.env.BASE_URL ?? 'http://localhost:3800';
const theme = process.argv[2] === 'dark' ? 'dark' : 'light';
const outFile = resolve(process.argv[3] ?? `docs/launch/loanshelf-demo-${theme}.mp4`);
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const W = 1920;
const H = 1080;
const password = 'demo-video-password-42';
const framesDir = join(tmpdir(), `loanshelf-demo-${theme}`);
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });
mkdirSync(resolve(outFile, '..'), { recursive: true });

const people = {
  isabel: { name: 'Isabel Moreno', email: 'isabel.moreno@lab.example' },
  john: { name: 'John Doe', email: 'john.doe@lab.example' },
  aisha: { name: 'Aisha Khan', email: 'aisha.khan@lab.example' },
  liam: { name: 'Liam Chen', email: 'liam.chen@lab.example' },
  sara: { name: 'Sara Ahmed', email: 'sara.ahmed@lab.example' },
};

// ---- off-camera staging ------------------------------------------------------
if (!process.env.RESET_SECRET) throw new Error('Set RESET_SECRET.');
const reset = await fetch(`${base}/api/admin/reset`, {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.RESET_SECRET}` },
});
if (!reset.ok) throw new Error(`Reset failed: ${reset.status}`);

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
const HOUR = 3600000;
const browser = await chromium.launch();
async function backstage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  return { context, page: await context.newPage() };
}
async function signUp(page, who) {
  await page.goto(`${base}/signup`);
  await page.getByLabel('Full name').fill(who.name);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/signup'));
}
async function bookKit(page, names, from, to) {
  await page.goto(from ? `${base}/?${new URLSearchParams({ from, to })}` : `${base}/`);
  for (const name of names) {
    await page.getByRole('button', { name: `Add ${name} to your kit` }).click();
    await page.getByRole('button', { name: `Remove ${name} from your kit` }).waitFor();
  }
  await page
    .getByRole('region', { name: 'Your kit' })
    .getByRole('button', { name: /^Book/ })
    .click();
  await page.waitForURL(/\/bookings\/BK-/);
  return page.url().match(/BK-[A-Z0-9]{5}/)[0];
}

const stage = await backstage();
await signUp(stage.page, people.isabel);
const managerCookies = await stage.context.cookies();
await stage.context.clearCookies();
await signUp(stage.page, people.sara);
const saraCode = await bookKit(
  stage.page,
  ['Canon Speedlite 188A'],
  labLocal(10 * 60000),
  labLocal(26 * HOUR),
);
await stage.context.clearCookies();
await signUp(stage.page, people.aisha);
await bookKit(
  stage.page,
  ['Zoom H1 recorder', 'Sony ECM-MS907'],
  labLocal(90 * 60000),
  labLocal(50 * HOUR),
);
await stage.context.clearCookies();
await stage.context.addCookies(managerCookies);
await stage.page.goto(`${base}/desk?code=${saraCode}`);
await stage.page
  .getByRole('button', { name: /^Hand over LS-/ })
  .first()
  .click();
await stage.page
  .getByText(/handed over\./)
  .first()
  .waitFor();
await stage.context.close();
const liam = await backstage();
await signUp(liam.page, people.liam);

// ---- overlay: cursor, click ripple, captions ---------------------------------------
const overlay = () => {
  const install = () => {
    if (document.getElementById('demo-cursor')) return;
    const css = document.createElement('style');
    css.textContent = `
      #demo-cursor{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;will-change:transform;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
      .demo-ripple{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid #2f5bea;z-index:2147483646;pointer-events:none;animation:demo-ripple .5s ease-out forwards}
      @keyframes demo-ripple{from{transform:scale(.3);opacity:.9}to{transform:scale(1.4);opacity:0}}
      #demo-caption{position:fixed;left:50%;bottom:108px;z-index:2147483645;pointer-events:none;transform:translate(-50%,10px);opacity:0;
        transition:opacity .35s ease,transform .35s ease;background:rgba(11,13,18,.92);color:#fff;font:600 25px/1.2 Geist,"Segoe UI",system-ui,sans-serif;
        padding:15px 28px;border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.3);white-space:nowrap;letter-spacing:-.1px}
      #demo-caption.on{opacity:1;transform:translate(-50%,0)}
      #demo-caption b{display:inline-grid;place-items:center;min-width:32px;height:32px;margin-right:14px;border-radius:9px;background:#2f5bea;color:#fff;font-size:17px;vertical-align:2px}`;
    document.head.appendChild(css);
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.innerHTML =
      '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2.5v17.2l4.6-4.4 3 6.6 3.1-1.4-3-6.5 6.4-.3z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    const start = JSON.parse(sessionStorage.getItem('demo-cursor') ?? '[1400,700]');
    cursor.style.transform = `translate(${start[0] - 3}px, ${start[1] - 2}px)`;
    document.body.appendChild(cursor);
    const caption = document.createElement('div');
    caption.id = 'demo-caption';
    document.body.appendChild(caption);
    const saved = sessionStorage.getItem('demo-caption');
    if (saved) {
      const [s, t] = JSON.parse(saved);
      caption.innerHTML = s ? `<b>${s}</b>${t}` : t;
      caption.classList.add('on');
    }
    window.addEventListener(
      'mousemove',
      (e) => {
        sessionStorage.setItem('demo-cursor', JSON.stringify([e.clientX, e.clientY]));
        cursor.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)`;
      },
      true,
    );
    window.addEventListener(
      'mousedown',
      (e) => {
        const r = document.createElement('div');
        r.className = 'demo-ripple';
        r.style.left = `${e.clientX}px`;
        r.style.top = `${e.clientY}px`;
        document.body.appendChild(r);
        setTimeout(() => r.remove(), 600);
      },
      true,
    );
    window.__caption = (step, text) => {
      const el = document.getElementById('demo-caption');
      if (!text) {
        sessionStorage.removeItem('demo-caption');
        return el.classList.remove('on');
      }
      sessionStorage.setItem('demo-caption', JSON.stringify([step, text]));
      const show = () => {
        el.innerHTML = step ? `<b>${step}</b>${text}` : text;
        el.classList.add('on');
      };
      if (el.classList.contains('on')) {
        el.classList.remove('on');
        setTimeout(show, 260);
      } else show();
    };
  };
  if (document.body) install();
  else document.addEventListener('DOMContentLoaded', install);
};

const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await ctx.addInitScript((t) => localStorage.setItem('loanshelf-theme', t), theme);
await ctx.addInitScript(overlay);
const page = await ctx.newPage();
await page.goto(`${base}/`);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(800);

// ---- helpers -------------------------------------------------------------------
let cur = { x: W * 0.7, y: H * 0.6 };
await page.mouse.move(cur.x, cur.y);
const wait = (ms) => page.waitForTimeout(ms);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
async function glide(x, y, ms = 700) {
  const from = { ...cur };
  const dist = Math.hypot(x - from.x, y - from.y);
  const dur = Math.max(260, Math.min(ms, 300 + dist * 0.5));
  const t0 = Date.now();
  for (;;) {
    const k = Math.min(1, (Date.now() - t0) / dur);
    const e = ease(k);
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
    if (k >= 1) break;
    await wait(8);
  }
  cur = { x, y };
}
/** Smoothly scrolls the window so the element sits comfortably in view. */
async function reveal(loc) {
  const moved = await loc.evaluate((el, h) => {
    const r = el.getBoundingClientRect();
    if (r.top >= 90 && r.bottom <= h - 170) return false;
    window.scrollTo({ top: window.scrollY + r.top - (h - r.height) / 2 + 40, behavior: 'smooth' });
    return true;
  }, H);
  if (moved) await wait(750);
}
async function scrollTo(y, ms = 900) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'smooth' }), y);
  await wait(ms);
}
async function point(loc, ms) {
  await loc.waitFor({ state: 'visible' });
  await reveal(loc);
  const b = await loc.boundingBox();
  await glide(b.x + b.width / 2, b.y + b.height / 2, ms);
}
async function click(loc, { after = 450, ms } = {}) {
  await point(loc, ms);
  await wait(110);
  await page.mouse.down();
  await wait(60);
  await page.mouse.up();
  await wait(after);
}
const caption = (step, text) => page.evaluate(([s, t]) => window.__caption?.(s, t), [step, text]);
async function type(text, delay = 45) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await wait(delay + Math.random() * 30);
  }
}
async function fill(label, text, delay) {
  await click(page.getByLabel(label, { exact: true }), { after: 120 });
  await type(text, delay);
}
const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const link = (name) => page.getByRole('link', { name, exact: typeof name === 'string' });

// ---- screencast --------------------------------------------------------------------
const cdp = await ctx.newCDPSession(page);
const stamps = [];
const frames = [];
cdp.on('Page.screencastFrame', (f) => {
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  stamps.push(f.metadata.timestamp);
  frames.push(f.data);
});
await cdp.send('Page.startScreencast', {
  format: 'jpeg',
  quality: 90,
  maxWidth: W,
  maxHeight: H,
  everyNthFrame: 1,
});

// ---- the tour ------------------------------------------------------------------------
await caption('', 'LoanShelf: book lab equipment by the date, and never twice');
await wait(3000);

// 1. Sign up
await caption('1', 'A student creates an account');
await click(link('Sign up'), { after: 700 });
await fill('Full name', people.john.name);
await fill('Email', people.john.email, 30);
await fill('Password', password, 25);
await wait(250);
await click(button('Create account'), { after: 300 });
await page.waitForURL((u) => u.pathname === '/');
await page.getByRole('heading', { name: 'Equipment' }).waitFor();
await wait(900);

// 2. Browse by date
await caption('2', 'Every card answers for your dates: how many are free');
await point(page.getByRole('button', { name: /^Change dates/ }));
await wait(900);
await click(link('Cameras'), { after: 1200 });
await click(link('All'), { after: 900 });
await point(page.locator('.strip').first());
await wait(1200);

// 3. Item page
await caption('3', 'Each item: its units, a 14-day calendar, what is in the bag');
await click(link('Canon EOS 5D Mark II + 50mm'), { after: 300 });
await page.getByRole('heading', { name: 'Canon EOS 5D Mark II + 50mm', level: 1 }).waitFor();
await wait(900);
await point(page.locator('.lane').first());
await wait(1600);
await click(page.getByText('In the bag', { exact: true }), { after: 1200 });
await click(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Browse' }), {
  after: 300,
});
await page.getByRole('heading', { name: 'Equipment' }).waitFor();
await scrollTo(0, 400);

// 4. Build a kit
await caption('4', 'Add a camera, a tripod and a microphone to one kit');
for (const name of ['Canon EOS 5D Mark II + 50mm', 'Gitzo 1541T tripod', 'Blue Yeti microphone']) {
  await click(button(`Add ${name} to your kit`), { after: 200 });
  await button(`Remove ${name} from your kit`).waitFor();
  await wait(500);
}
await point(page.getByRole('region', { name: 'Your kit' }));
await wait(1000);

// 5. The race: Liam books the only Blue Yeti a moment earlier, in another browser.
await caption('5', 'Meanwhile, Liam books the only Blue Yeti for the same weekend');
await point(button('Remove Blue Yeti microphone from your kit'));
await bookKit(liam.page, ['Blue Yeti microphone']);
await wait(500);
await click(page.getByRole('region', { name: 'Your kit' }).getByRole('button', { name: /^Book/ }), {
  after: 200,
});
const dialog = page.getByRole('alertdialog');
await dialog.waitFor();
await caption('5', 'Postgres refuses the overlap: nothing is booked, and you get options');
await wait(1500);
await point(dialog.locator('.option').first());
await wait(1300);
await click(dialog.getByText('Change my kit'), { after: 700 });

// 6. Book the rest, get the pass
await caption('6', 'Book the rest and get a QR pickup pass');
await click(button('Remove Blue Yeti microphone from your kit'), { after: 300 });
await button('Add Blue Yeti microphone to your kit')
  .or(page.getByText('Unavailable').first())
  .first()
  .waitFor();
await wait(600);
await click(page.getByRole('region', { name: 'Your kit' }).getByRole('button', { name: /^Book/ }), {
  after: 300,
});
await page.waitForURL(/\/bookings\/BK-/);
await wait(1200);
await point(page.getByRole('img', { name: /QR code for booking/ }));
await wait(2200);

// 7. Switch to the lab manager
await caption('7', 'At the counter: Isabel, the lab manager');
await click(button('Account menu for John Doe'), { after: 400 });
await click(page.getByRole('menuitem', { name: 'Sign out' }), { after: 300 });
await page.waitForURL(/\/login/);
await fill('Email', people.isabel.email, 28);
await fill('Password', password, 22);
await click(button('Sign in'), { after: 300 });
await page.waitForURL(/\/desk/);
await wait(800);
await caption('7', 'Today: what is out, what is due, what is being repaired');
await point(page.getByRole('list', { name: 'The lab right now' }));
await wait(1800);

// 8. Hand over Aisha's kit
await caption('8', 'Aisha arrives: check each item and hand it over');
await click(page.locator('.agenda a', { hasText: 'Aisha Khan' }), { after: 300 });
await page.getByRole('heading', { name: /Aisha Khan is picking up/ }).waitFor();
await wait(1200);
for (let i = 0; i < 2; i++) {
  const give = page.getByRole('button', { name: /^Hand over LS-\d{4}$/ }).first();
  const tag = (await give.innerText()).replace('Hand over ', '').trim();
  await click(give, { after: 200 });
  await page.getByText(`${tag} handed over.`).first().waitFor();
  await wait(1100);
}

// 9. A damaged return
await caption('9', 'Sara returns a flash with a cracked tube');
const lookup = page.getByPlaceholder(/LS-0003/);
await click(lookup, { after: 120 });
await type('LS-0024', 70);
await click(button('Open'), { after: 300 });
await page.getByRole('button', { name: 'Check in LS-0024' }).waitFor();
await wait(800);
const back = page.locator('form', { has: page.getByRole('button', { name: 'Check in LS-0024' }) });
await click(back.getByRole('radio', { name: /Damaged/ }), { after: 300 });
await click(back.getByLabel('Notes (optional)'), { after: 120 });
await type('Flash tube cracked; fires only every few tries.', 30);
await wait(300);
await click(back.getByRole('button', { name: 'Check in LS-0024' }), { after: 300 });
await page.getByText('LS-0024 checked in and sent for repair.').first().waitFor();
await caption('9', 'Marked Damaged, so it goes to repair and nobody can book it');
await wait(2200);

// 10. History
await caption('10', 'Every step is in a history the database won’t let anyone edit');
await click(link('History'), { after: 300 });
await page.waitForURL(/history|\/models\//);
const history = page.getByRole('heading', { name: /History of LS-0024/ });
await history.waitFor();
await reveal(history);
await page.evaluate(() => {
  const h = [...document.querySelectorAll('h2')].find((x) =>
    x.textContent.startsWith('History of'),
  );
  window.scrollTo({
    top: h.getBoundingClientRect().top + window.scrollY - 120,
    behavior: 'smooth',
  });
});
await wait(1000);
await glide(W * 0.6, H * 0.45);
await wait(2600);

// 11. People
await caption('11', 'The first account runs the lab and can promote others');
await click(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'People' }), {
  after: 300,
});
await page.getByRole('heading', { name: 'People' }).waitFor();
await wait(900);
await point(page.getByRole('button', { name: 'Make manager' }).first());
await wait(2000);

// End card
await caption('', '');
await page.evaluate((dark) => {
  const v = document.createElement('div');
  v.style.cssText = `position:fixed;inset:0;background:${dark ? '#0b0c0e' : '#ffffff'};opacity:0;transition:opacity .5s ease;z-index:2147483647`;
  document.body.appendChild(v);
  requestAnimationFrame(() => requestAnimationFrame(() => (v.style.opacity = '1')));
}, theme === 'dark');
await wait(650);
const dark = theme === 'dark';
await page.setContent(`<!doctype html><html><head><style>
  body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;background:${dark ? '#0b0c0e' : '#ffffff'};color:${dark ? '#edeef0' : '#0b0d12'};font-family:Geist,"Segoe UI",system-ui,sans-serif}
  .mark{display:flex;align-items:center;gap:16px;font-size:46px;font-weight:700;letter-spacing:-.02em}
  .mark i{width:56px;height:56px;border-radius:14px;background:#2f5bea;display:grid;place-items:center}
  .mark i::after{content:"";width:26px;height:16px;border:5px solid #fff;border-top:0;border-radius:0 0 4px 4px;margin-top:6px}
  p{margin:0;font-size:26px;color:${dark ? '#a0a5ad' : '#5f6672'}}
  pre{margin:0;padding:22px 30px;border-radius:14px;background:#0b0d12;color:#e6e8ee;font:20px/1.6 Consolas,monospace;border:1px solid ${dark ? '#26282c' : '#0b0d12'}}
  pre b{color:#8aa1ff;font-weight:400}
  .url{font-size:26px;font-weight:600;color:${dark ? '#8aa1ff' : '#2f5bea'}}
</style></head><body>
  <div class="mark"><i></i>LoanShelf</div>
  <p>Two people can never book the same unit. Postgres guarantees it.</p>
  <pre><b>EXCLUDE USING</b> gist ("itemId" <b>WITH</b> =, period <b>WITH</b> &amp;&amp;)
  <b>WHERE</b> (status <b>IN</b> ('BOOKED', 'CHECKED_OUT'))</pre>
  <div class="url">loanshelf-danialwajahat.vercel.app</div>
</body></html>`);
await page.mouse.move(W + 50, H + 50);
await page.evaluate(() => document.getElementById('demo-cursor')?.remove());
await wait(5000);

const stoppedAt = Date.now() / 1000;
await cdp.send('Page.stopScreencast');
await browser.close();

// ---- encode ---------------------------------------------------------------------
frames.forEach((data, i) =>
  writeFileSync(join(framesDir, `f${String(i).padStart(5, '0')}.jpg`), Buffer.from(data, 'base64')),
);
const lines = [];
for (let i = 0; i < stamps.length; i++) {
  const d =
    i + 1 < stamps.length
      ? stamps[i + 1] - stamps[i]
      : Math.min(5, Math.max(0.5, stoppedAt - stamps[i]));
  lines.push(
    `file '${join(framesDir, `f${String(i).padStart(5, '0')}.jpg`).replaceAll('\\', '/')}'`,
    `duration ${d.toFixed(4)}`,
  );
}
lines.push(
  `file '${join(framesDir, `f${String(stamps.length - 1).padStart(5, '0')}.jpg`).replaceAll('\\', '/')}'`,
);
writeFileSync(join(framesDir, 'list.txt'), lines.join('\n'));
const length = lines
  .filter((l) => l.startsWith('duration'))
  .reduce((s, l) => s + Number(l.slice(9)), 0);
console.log(`${stamps.length} frames over ${length.toFixed(1)} s`);
const r = spawnSync(
  ffmpeg,
  [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    join(framesDir, 'list.txt'),
    '-t',
    length.toFixed(2),
    '-vf',
    `fps=60,scale=${W}:${H}:flags=lanczos,format=yuv420p`,
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '18',
    '-movflags',
    '+faststart',
    outFile,
  ],
  { stdio: 'inherit' },
);
if (r.status !== 0) process.exit(r.status ?? 1);
console.log('wrote', outFile);
