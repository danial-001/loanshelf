import { z } from 'zod';
/** The kit tray lives in an HTTP-only cookie so the server renders it (no client store). */
export const KIT_COOKIE = 'ls-kit';
export const TOUR_COOKIE = 'ls-tour';
const ids = z.array(z.uuid()).max(5);
export function parseKit(value: string | undefined) {
  const parsed = ids.safeParse((value ?? '').split(',').filter(Boolean));
  return parsed.success ? [...new Set(parsed.data)] : [];
}
export type TourState = { step: 1 | 2 | 3 | 4 | 5; code?: string; tag?: string; off?: boolean };
export function parseTour(value: string | undefined): TourState {
  try {
    const raw = JSON.parse(value ?? '{}');
    const step = [1, 2, 3, 4, 5].includes(raw.step) ? raw.step : 1;
    return {
      step,
      code:
        typeof raw.code === 'string' && /^BK-[A-Z0-9]{5}$/.test(raw.code) ? raw.code : undefined,
      tag: typeof raw.tag === 'string' && /^LS-\d{4}$/.test(raw.tag) ? raw.tag : undefined,
      off: raw.off === true,
    };
  } catch {
    return { step: 1 };
  }
}
/** Same rule as the session cookie: Secure only when the app is served over HTTPS. */
export const cookieBase = {
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: (process.env.APP_URL ?? '').startsWith('https://'),
};
