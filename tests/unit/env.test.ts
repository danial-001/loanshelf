import { describe, expect, it } from 'vitest';
// Import after loading a valid local configuration; schema validation itself is pure.
import 'dotenv/config';
import { serverEnvSchema } from '../../src/lib/env';
const valid = {
  DATABASE_URL: 'postgresql://localhost/db',
  DIRECT_URL: 'postgresql://localhost/db',
  JWT_SECRET: 'j'.repeat(32),
  LAB_TIMEZONE: 'Asia/Karachi',
  APP_URL: 'http://localhost:3000',
};
describe('environment boundary', () => {
  it('accepts a minimal valid configuration and treats an empty reset secret as unset', () => {
    expect(serverEnvSchema.parse(valid).RESET_SECRET).toBeUndefined();
    expect(serverEnvSchema.parse({ ...valid, RESET_SECRET: '' }).RESET_SECRET).toBeUndefined();
  });
  it.each([
    { DATABASE_URL: '' },
    { LAB_TIMEZONE: 'not/a/zone' },
    { JWT_SECRET: 'short' },
    { JWT_SECRET: undefined },
    { RESET_SECRET: 'short' },
    { NODE_ENV: 'production', APP_URL: 'http://example.com' },
  ])('fails fast on invalid configuration %j', (change) => {
    expect(serverEnvSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});
