import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { users } from '@/server/services/users';
import { AUTH_COOKIE } from './cookies';
import { verifyToken } from './jwt';

/**
 * The signed-in person for this request, or null. The JWT proves who they are; the role and
 * existence are re-read from the database so a promotion or deletion applies immediately.
 */
export const getCurrentUser = cache(async () => {
  const claims = await verifyToken((await cookies()).get(AUTH_COOKIE)?.value);
  if (!claims) return null;
  const user = await users.byId(null, claims.sub);
  if (!user) return null;
  return { ...user, requestId: (await headers()).get('x-request-id') ?? undefined };
});
export async function requireUser(next = '/me') {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}
export async function requireManager() {
  const user = await requireUser('/desk');
  if (user.role !== 'MANAGER') redirect('/?notice=manager-only');
  return user;
}
