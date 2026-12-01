import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { env } from '@/lib/env';
export async function health(actor: Actor) {
  assertCan(actor, 'items.read');
  await db.$queryRaw`SELECT 1`;
  return { status: 'ok', database: 'reachable', version: env.APP_VERSION };
}
