import 'dotenv/config';
import { seedInventory } from '../src/server/services/inventory';
import { SYSTEM_ACTOR } from '../src/server/auth/policy';
import { db } from '../src/server/db/client';
try {
  console.info(await seedInventory(SYSTEM_ACTOR));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Seeding the equipment failed.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
