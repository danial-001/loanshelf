import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

export const PASSWORD = 'e2e-test-password-42';
export const MANAGER = { name: 'Lab Manager', email: 'manager@e2e.test' };

/** Wipe accounts and bookings and reload the equipment through the protected reset endpoint. */
export async function resetInventory(request: APIRequestContext) {
  const secret = process.env.RESET_SECRET;
  if (!secret) throw new Error('Set RESET_SECRET for e2e runs (it guards the inventory reset).');
  const response = await request.post('/api/admin/reset', {
    headers: { authorization: `Bearer ${secret}` },
    timeout: 120_000,
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

export async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await expect(page.getByLabel('Full name')).toHaveCount(1);
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/signup'));
}

export async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await expect(page.getByLabel('Email')).toHaveCount(1);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

/** After a reset the lab has no people: the first sign-up becomes its manager. */
export async function createManager(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signUp(page, MANAGER.name, MANAGER.email);
  await expect(page).toHaveURL(/\/desk/);
  await context.close();
}

let counter = 0;
/** A new borrower account with a unique email. */
export async function signUpBorrower(page: Page, name = 'Test Borrower') {
  const email = `borrower-${Date.now()}-${counter++}@e2e.test`;
  await signUp(page, name, email);
  return email;
}

/** A far-away weekend so test bookings never overlap each other. */
export function farWindow(daysAhead = 20) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  const day = (offset: number) => {
    const x = new Date(+d + offset * 86_400_000);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  return { from: `${day(0)}T10:00`, to: `${day(1)}T18:00` };
}
