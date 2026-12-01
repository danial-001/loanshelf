import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
export default async function setup() {
  const target = new URL(process.env.TEST_DATABASE_URL!);
  // This test suite drops/recreates only explicitly test-named databases.
  const name = target.pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(name)) throw new Error('Test database name must end in _test.');
  const adminUrl = new URL(target);
  adminUrl.pathname = '/postgres';
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  execFileSync(
    process.execPath,
    [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
    {
      env: { ...process.env, DATABASE_URL: target.toString(), DIRECT_URL: target.toString() },
      stdio: 'inherit',
    },
  );
}
