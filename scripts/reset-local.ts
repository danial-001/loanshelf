import 'dotenv/config';
import { env } from '../src/lib/env';
import { seedInventory } from '../src/server/services/inventory';
import { SYSTEM_ACTOR } from '../src/server/auth/policy';
import { db } from '../src/server/db/client';
// Wipes accounts, bookings and history, then reloads the equipment. Local databases only.
const target = new URL(env.DATABASE_URL);
try {
  if (
    !['localhost', '127.0.0.1'].includes(target.hostname) ||
    !['/loanshelf', '/loanshelf_test'].includes(target.pathname) ||
    env.NODE_ENV === 'production'
  )
    throw new Error('The local reset only runs against the local loanshelf databases.');
  console.info(await seedInventory(SYSTEM_ACTOR, { reset: true }));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Reset failed; nothing was changed.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
