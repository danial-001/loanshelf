import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { fixture, sql } from './fixtures';
import { db } from '../../src/server/db/client';
import { userServices } from '../../src/server/services/users';

let clock: Date;
const users = userServices({ now: () => clock });
const person = {
  email: 'Person@fixture.invalid',
  name: 'Fixture Person',
  password: 'A-fixture-password-123',
};
async function noAccounts() {
  await sql.query('TRUNCATE "User", "LoginAttempt" CASCADE');
}
beforeEach(async () => {
  await fixture();
  clock = new Date('2026-12-01T05:00:00Z');
});
afterAll(async () => {
  await db.$disconnect();
  await sql.end();
});

describe('accounts and password auth', () => {
  it('signs up a borrower once a manager exists, hashes with argon2id, ignores a requested role', async () => {
    const user = await users.signup(null, { ...person, role: 'MANAGER' });
    expect(user.role).toBe('BORROWER');
    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.email).toBe(person.email.toLowerCase());
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(users.signup(null, person)).rejects.toHaveProperty('code', 'INVALID_CREDENTIALS');
  });

  it('makes the very first account the lab manager, exactly once under concurrency', async () => {
    await noAccounts();
    expect(await users.hasManager(null)).toBe(false);
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        users.signup(null, { ...person, email: `first${n}@fixture.invalid` }),
      ),
    );
    expect(results.filter((u) => u.role === 'MANAGER')).toHaveLength(1);
    expect(await users.hasManager(null)).toBe(true);
  });

  it('the system inventory account never counts as a manager and cannot sign in', async () => {
    await noAccounts();
    await sql.query(
      `INSERT INTO "User" (id,email,name,"passwordHash",role,"isSystem")
       VALUES (gen_random_uuid(),'inventory@loanshelf.system','Lab inventory','!','MANAGER',true)`,
    );
    expect(await users.hasManager(null)).toBe(false);
    expect((await users.signup(null, person)).role).toBe('MANAGER');
    await expect(
      users.login(null, { email: 'inventory@loanshelf.system', password: 'anything-at-all' }),
    ).rejects.toHaveProperty('code', 'INVALID_CREDENTIALS');
  });

  it('throttles five failures for 15 minutes after the fifth failure, then allows login', async () => {
    await users.signup(null, person);
    for (let i = 0; i < 5; i++) {
      clock = new Date(+clock + 60000);
      await expect(
        users.login(null, { ...person, password: 'incorrect-password' }),
      ).rejects.toHaveProperty('code', 'INVALID_CREDENTIALS');
    }
    clock = new Date(+clock + 11 * 60000);
    await expect(users.login(null, person)).rejects.toHaveProperty('code', 'THROTTLED');
    clock = new Date(+clock + 4 * 60000);
    expect((await users.login(null, person)).role).toBe('BORROWER');
    expect(await db.loginAttempt.count()).toBe(0);
  });

  it('uses generic credential errors for unknown accounts and rejects weak passwords', async () => {
    await expect(users.login(null, person)).rejects.toHaveProperty('code', 'INVALID_CREDENTIALS');
    await expect(users.signup(null, { ...person, password: 'password123' })).rejects.toThrow();
  });

  it('managers change roles; borrowers cannot; the last manager cannot step down', async () => {
    const f = await fixture();
    const manager = { id: f.managerId, role: 'MANAGER' as const };
    const borrower = { id: f.borrowerId, role: 'BORROWER' as const };
    await expect(
      users.setRole(borrower, { userId: f.borrowerId, role: 'MANAGER' }),
    ).rejects.toHaveProperty('code', 'FORBIDDEN');
    await expect(
      users.setRole(manager, { userId: f.managerId, role: 'BORROWER' }),
    ).rejects.toHaveProperty('code', 'INVALID_STATE');
    await users.setRole(manager, { userId: f.borrowerId, role: 'MANAGER' });
    await users.setRole(manager, { userId: f.managerId, role: 'BORROWER' });
    expect((await db.user.findUniqueOrThrow({ where: { id: f.managerId } })).role).toBe('BORROWER');
    expect(await users.byId(manager, f.borrowerId)).toMatchObject({ role: 'MANAGER' });
  });
});
