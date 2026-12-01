import { describe, expect, it } from 'vitest';
// Import after loading a valid local configuration; schema validation itself is pure.
import 'dotenv/config';
import { serverEnvSchema } from '../../src/lib/env';
const valid = {
  DATABASE_URL: 'postgresql://localhost/db',
  DIRECT_URL: 'postgresql://localhost/db',
  CRON_SECRET: 'x'.repeat(32),
  DEMO_MODE: 'false',
  LAB_TIMEZONE: 'Asia/Karachi',
  APP_URL: 'http://localhost:3000',
  DEMO_PASSWORD: 'seed-password-only',
};
describe('environment boundary', () => {
  it('parses explicit booleans rather than truthy strings', () => {
    expect(serverEnvSchema.parse(valid).DEMO_MODE).toBe(false);
    expect(serverEnvSchema.parse({ ...valid, DEMO_MODE: 'true' }).DEMO_MODE).toBe(true);
  });
  it.each([
    { DATABASE_URL: '' },
    { LAB_TIMEZONE: 'not/a/zone' },
    { CRON_SECRET: 'short' },
    { DEMO_MODE: 'yes' },
    { NODE_ENV: 'production', APP_URL: 'http://example.com' },
  ])('fails fast on invalid configuration %j', (change) => {
    expect(serverEnvSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});
