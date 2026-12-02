import { env } from '@/lib/env';

/** The signed JWT lives in this cookie. HttpOnly, so page scripts can never read it. */
export const AUTH_COOKIE = 'loanshelf_token';
export const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export function authCookieOptions(appUrl: string) {
  return {
    httpOnly: true,
    secure: appUrl.startsWith('https://'),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: TOKEN_TTL_SECONDS,
  };
}
export const cookieOptions = authCookieOptions(env.APP_URL);
