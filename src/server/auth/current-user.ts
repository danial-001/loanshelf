import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { users } from '@/server/services/users';
import { env } from '@/lib/env';
export const SESSION_COOKIE = 'loanshelf_session';
export const cookieOptions = {
  httpOnly: true,
  secure: env.APP_URL.startsWith('https://'),
  sameSite: 'lax' as const,
  path: '/',
};
export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await users.validateSession(null, token);
  if (!session) return null;
  return { ...session.user, requestId: (await headers()).get('x-request-id') ?? undefined };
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
