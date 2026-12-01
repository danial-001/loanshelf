import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { fixture, sql } from './fixtures';
import { db } from '../../src/server/db/client';
import { userServices, tokenHash } from '../../src/server/services/users';
import { DAY } from '../../src/domain/booking';
import { env } from '../../src/lib/env';
let clock: Date;
const users = userServices({ now: () => clock });
const signup = {
  email: 'Fictional@fixture.invalid',
  name: 'Fictional Person',
  password: 'A-fixture-password-123',
};
beforeEach(async () => {
  await fixture();
  clock = new Date('2026-12-01T05:00:00Z');
});
afterAll(async () => {
  await db.$disconnect();
  await sql.end();
});
describe('database sessions and password auth', () => {
  it('signs up only a borrower, hashes with argon2id, and stores only the token hash', async () => {
    const session = await users.signup(null, { ...signup, role: 'MANAGER' });
    expect(session.user.role).toBe('BORROWER');
    const user = await db.user.findUniqueOrThrow({ where: { id: session.user.id } });
    expect(user.email).toBe(signup.email.toLowerCase());
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    const stored = await db.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.tokenHash).toBe(tokenHash(session.token));
    expect(stored.tokenHash).not.toBe(session.token);
    expect(await users.validateSession(null, session.token)).toMatchObject({
      user: { id: user.id },
      refreshed: false,
    });
    expect(await users.validateSession(null, 'invalid')).toBeNull();
    await expect(users.signup(null, signup)).rejects.toHaveProperty('code', 'INVALID_CREDENTIALS');
  });
  it('expires sessions, refreshes at most daily, and logout revokes immediately', async () => {
    const session = await users.signup(null, signup);
    const original = session.expiresAt;
    clock = new Date(+clock + DAY);
    expect(await users.validateSession(null, session.token)).toMatchObject({
      refreshed: true,
      expiresAt: new Date(+original + DAY),
    });
    expect(await users.validateSession(null, session.token)).toMatchObject({ refreshed: false });
    await users.logout(null, session.token);
    expect(await users.validateSession(null, session.token)).toBeNull();
    const again = await users.login(null, signup);
    clock = new Date(+again.expiresAt);
    expect(await users.validateSession(null, again.token)).toBeNull();
  });
  it('throttles five failures for 15 minutes after the fifth failure, then allows login', async () => {
    await users.signup(null, signup);
    for (let i = 0; i < 5; i++) {
      clock = new Date(+clock + 60000);
      await expect(
        users.login(null, { ...signup, password: 'incorrect-password' }),
      ).rejects.toHaveProperty('code', 'INVALID_CREDENTIALS');
    }
    clock = new Date(+clock + 11 * 60000);
    await expect(users.login(null, signup)).rejects.toHaveProperty('code', 'THROTTLED');
    clock = new Date(+clock + 4 * 60000);
    expect((await users.login(null, signup)).user.role).toBe('BORROWER');
    expect(await db.loginAttempt.count()).toBe(0);
  });
  it('uses generic credential errors for unknown accounts and rejects weak passwords', async () => {
    await expect(users.login(null, signup)).rejects.toHaveProperty('code', 'INVALID_CREDENTIALS');
    await expect(users.signup(null, { ...signup, password: 'password123' })).rejects.toThrow();
  });
  it('refreshes a session only once when requests arrive concurrently', async () => {
    const session = await users.signup(null, signup);
    clock = new Date(+clock + DAY);
    const results = await Promise.all([
      users.validateSession(null, session.token),
      users.validateSession(null, session.token),
    ]);
    expect(results.filter((r) => r?.refreshed)).toHaveLength(1);
    expect(results.every((r) => r?.user.id === session.user.id)).toBe(true);
  });
  it('demo sign-in requires DEMO_MODE and a seeded isDemo account', async () => {
    const previous = env.DEMO_MODE;
    env.DEMO_MODE = false;
    try {
      await expect(users.demo(null, 'MANAGER')).rejects.toHaveProperty('code', 'FORBIDDEN');
    } finally {
      env.DEMO_MODE = previous;
    }
    await expect(users.demo(null, 'MANAGER')).rejects.toHaveProperty('code', 'NOT_FOUND');
  });
});
