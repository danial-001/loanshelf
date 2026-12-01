import { env } from '@/lib/env';
export const SESSION_COOKIE = 'loanshelf_session';
export function sessionCookieOptions(appUrl: string) {
  return {
    httpOnly: true,
    secure: appUrl.startsWith('https://'),
    sameSite: 'lax' as const,
    path: '/',
  };
}
export const cookieOptions = sessionCookieOptions(env.APP_URL);
