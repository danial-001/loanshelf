import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { env } from '@/lib/env';
import { TOKEN_TTL_SECONDS } from './cookies';

const ISSUER = 'loanshelf';
const AUDIENCE = 'loanshelf-web';
const key = () => new TextEncoder().encode(env.JWT_SECRET);
const claimsSchema = z.object({ sub: z.uuid(), role: z.enum(['BORROWER', 'MANAGER']) });
export type TokenClaims = z.infer<typeof claimsSchema>;

/** Issue a signed sign-in token (HS256, 7 days). It carries only the user id and role. */
export async function signToken(claims: TokenClaims, now = new Date()) {
  const iat = Math.floor(+now / 1000);
  return new SignJWT({ role: claims.role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(iat + TOKEN_TTL_SECONDS)
    .sign(key());
}

/**
 * Verify signature, algorithm, issuer, audience and expiry. Returns null for anything
 * invalid, so a tampered or expired token behaves exactly like no token.
 */
export async function verifyToken(token: string | undefined, now = new Date()) {
  if (!token || token.length > 2048) return null;
  try {
    const { payload } = await jwtVerify(token, key(), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
      currentDate: now,
    });
    const parsed = claimsSchema.safeParse(payload);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
