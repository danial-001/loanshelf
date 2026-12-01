import 'dotenv/config';
import { env } from '../src/lib/env';
import { seedDemo } from '../src/server/services/demo';
import { SYSTEM_ACTOR } from '../src/server/auth/policy';
import { db } from '../src/server/db/client';
const target = new URL(env.DATABASE_URL);
try {
  if (
    !['localhost', '127.0.0.1'].includes(target.hostname) ||
    !['/loanshelf', '/loanshelf_test'].includes(target.pathname) ||
    env.NODE_ENV === 'production'
  ) {
    throw new Error('CLI demo reset is restricted to the local loanshelf/loanshelf_test database.');
  }
  console.info(await seedDemo(SYSTEM_ACTOR, { reset: true }));
} catch (error) {
  console.error(
    error instanceof Error && error.message.startsWith('CLI demo reset')
      ? error.message
      : 'Demo reset failed; the transaction was rolled back.',
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
