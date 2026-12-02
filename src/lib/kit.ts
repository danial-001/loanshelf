import { z } from 'zod';
/** The booking cart lives in an HTTP-only cookie so the server renders it (no client store). */
export const KIT_COOKIE = 'ls-kit';
const ids = z.array(z.uuid()).max(5);
export function parseKit(value: string | undefined) {
  const parsed = ids.safeParse((value ?? '').split(',').filter(Boolean));
  return parsed.success ? [...new Set(parsed.data)] : [];
}
/** Same rule as the sign-in cookie: Secure only when the app is served over HTTPS. */
export const cookieBase = {
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: (process.env.APP_URL ?? '').startsWith('https://'),
};
