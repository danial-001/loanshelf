import { NextResponse, type NextRequest } from 'next/server';
import { users } from '@/server/services/users';
import { SESSION_COOKIE, cookieOptions } from '@/server/auth/cookies';
export async function proxy(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const development = process.env.NODE_ENV !== 'production';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com",
    "font-src 'self'",
    `connect-src 'self'${development ? ' ws: wss:' : ''}`,
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('x-request-id', requestId);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('x-request-id', requestId);
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set(
    'Permissions-Policy',
    `camera=${request.nextUrl.pathname === '/desk' ? '(self)' : '()'}, microphone=(), geolocation=()`,
  );
  // Refresh the browser expiry alongside the DB expiry; pages/services still authorize independently.
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      const session = await users.validateSession(null, token);
      if (!session) response.cookies.delete(SESSION_COOKIE);
      else if (session.refreshed)
        response.cookies.set(SESSION_COOKIE, token, {
          ...cookieOptions,
          expires: session.expiresAt,
        });
    } catch {
      /* Page/action error boundaries report database failure; public health must still respond. */
    }
  }
  return response;
}
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|catalogue/|uploads/).*)'],
};
