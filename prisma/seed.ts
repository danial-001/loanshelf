import 'dotenv/config';
import { seedDemo } from '../src/server/services/demo';
import { SYSTEM_ACTOR } from '../src/server/auth/policy';
import { db } from '../src/server/db/client';
try {
  console.info(await seedDemo(SYSTEM_ACTOR));
} catch {
  console.error(
    'Demo seed failed. Check configuration, migrations and whether the database is empty.',
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
