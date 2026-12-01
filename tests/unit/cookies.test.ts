import 'dotenv/config';
import { expect, it } from 'vitest';
import { sessionCookieOptions } from '../../src/server/auth/cookies';
it('uses private, same-site, path-scoped cookies with Secure on HTTPS', () => {
  expect(sessionCookieOptions('https://demo.example')).toEqual({
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
  });
  expect(sessionCookieOptions('http://localhost:3000').secure).toBe(false);
});
