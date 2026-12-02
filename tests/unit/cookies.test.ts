import 'dotenv/config';
import { expect, it } from 'vitest';
import { authCookieOptions, TOKEN_TTL_SECONDS } from '../../src/server/auth/cookies';
it('keeps the JWT in an HttpOnly, same-site, path-scoped cookie with Secure on HTTPS', () => {
  expect(authCookieOptions('https://loanshelf.example')).toEqual({
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: TOKEN_TTL_SECONDS,
  });
  expect(authCookieOptions('http://localhost:3000').secure).toBe(false);
  expect(TOKEN_TTL_SECONDS).toBe(7 * 24 * 60 * 60);
});
