import 'dotenv/config';
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
if (!process.env.TEST_DATABASE_URL || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
  throw new Error(
    'Set TEST_DATABASE_URL to a dedicated disposable database, different from DATABASE_URL.',
  );
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.DIRECT_URL = process.env.TEST_DATABASE_URL;
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    globalSetup: ['tests/integration/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
