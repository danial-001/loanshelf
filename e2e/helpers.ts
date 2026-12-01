import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** Restore the fictional demo data through the protected reset endpoint. */
export async function resetDemo(request: APIRequestContext) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error('Set CRON_SECRET for e2e runs (it guards the demo reset).');
  const response = await request.post('/api/cron/reset-demo', {
    headers: { authorization: `Bearer ${secret}` },
    timeout: 120_000,
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

export async function signInAs(page: Page, who: 'Ayesha' | 'Omar') {
  await page.goto('/login');
  await page
    .getByRole('button', {
      name: who === 'Ayesha' ? 'Book gear as Ayesha' : 'Run the desk as Omar',
    })
    .click();
  await page.waitForURL(who === 'Ayesha' ? /\/$|\/\?/ : /\/desk/);
}

/** A far-away weekend so seeded bookings never overlap the test window. */
export function farWindow(daysAhead = 20) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  const day = (offset: number) => {
    const x = new Date(+d + offset * 86_400_000);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  return { from: `${day(0)}T10:00`, to: `${day(1)}T18:00` };
}
