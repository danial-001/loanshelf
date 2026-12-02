import 'dotenv/config';
import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { signToken, verifyToken } from '../../src/server/auth/jwt';

const sub = '7d3c1e8a-3a52-4c8e-9a1f-2f6e3c9b1d40';
const now = new Date('2026-12-01T05:00:00Z');
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('sign-in tokens', () => {
  it('round-trips the user id and role', async () => {
    const token = await signToken({ sub, role: 'MANAGER' }, now);
    expect(await verifyToken(token, now)).toEqual({ sub, role: 'MANAGER' });
  });

  it('rejects expired, tampered, missing and foreign tokens', async () => {
    const token = await signToken({ sub, role: 'BORROWER' }, now);
    const later = new Date(+now + 7 * 24 * 3600 * 1000 + 1000);
    expect(await verifyToken(token, later)).toBeNull();

    const [header, payload, signature] = token.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const promoted = encode({ ...claims, role: 'MANAGER' });
    expect(await verifyToken([header, promoted, signature].join('.'), now)).toBeNull();

    expect(await verifyToken(undefined, now)).toBeNull();
    expect(await verifyToken('not.a.token', now)).toBeNull();

    const foreign = await new SignJWT({ role: 'MANAGER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(sub)
      .setIssuer('loanshelf')
      .setAudience('loanshelf-web')
      .setIssuedAt(Math.floor(+now / 1000))
      .setExpirationTime(Math.floor(+now / 1000) + 3600)
      .sign(new TextEncoder().encode('a-different-secret-that-is-long-enough-123'));
    expect(await verifyToken(foreign, now)).toBeNull();
  });

  it('refuses the unsigned "none" algorithm', async () => {
    const exp = Math.floor(+now / 1000) + 3600;
    const unsigned = [
      encode({ alg: 'none', typ: 'JWT' }),
      encode({ sub, role: 'MANAGER', iss: 'loanshelf', aud: 'loanshelf-web', exp }),
      '',
    ].join('.');
    expect(await verifyToken(unsigned, now)).toBeNull();
  });
});
