import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../../src/server/db/client';
import { seedInventory } from '../../src/server/services/inventory';
import { SYSTEM_ACTOR } from '../../src/server/auth/policy';
import { readFile } from 'node:fs/promises';
describe('equipment-only inventory seed', () => {
  afterAll(() => db.$disconnect());
  it('resets to equipment only: no people, bookings or loans; seed is idempotent', async () => {
    await expect(seedInventory(null, { reset: true })).rejects.toHaveProperty(
      'code',
      'UNAUTHENTICATED',
    );
    expect(await seedInventory(SYSTEM_ACTOR, { reset: true })).toMatchObject({
      seeded: true,
      items: 35,
      models: 13,
    });
    expect(await db.category.count()).toBe(6);
    expect(await db.model.count()).toBe(13);
    expect(await db.user.count()).toBe(1);
    expect(await db.user.count({ where: { isSystem: false } })).toBe(0);
    expect(await db.booking.count()).toBe(0);
    expect(await db.reservation.count()).toBe(0);
    expect(await db.loan.count()).toBe(0);
    expect(await db.item.count({ where: { state: 'ACTIVE' } })).toBe(35);
    const events = await db.custodyEvent.count();
    expect(events).toBe(35);
    expect(await seedInventory(SYSTEM_ACTOR)).toEqual({ seeded: false });
    expect(await db.item.count()).toBe(35);
    expect(await db.custodyEvent.count()).toBe(events);
  });
  it('refuses a non-reset seed into a database that already has real accounts', async () => {
    await db.$executeRawUnsafe('TRUNCATE "Item", "Model", "CustodyEvent" CASCADE');
    await db.user.create({
      data: { email: 'real@fixture.invalid', name: 'Real Person', passwordHash: 'x' },
    });
    await expect(seedInventory(SYSTEM_ACTOR)).rejects.toHaveProperty('code', 'INVALID_STATE');
    await seedInventory(SYSTEM_ACTOR, { reset: true });
  });
  it('a reset failure restores the entire previous ledger and inventory', async () => {
    const before = await db.custodyEvent.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
    await db.$executeRawUnsafe(
      `CREATE FUNCTION seed_failure_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test reset failure'; END; $$`,
    );
    await db.$executeRawUnsafe(
      `CREATE TRIGGER seed_failure_fixture BEFORE INSERT ON "Item" FOR EACH ROW WHEN (NEW."assetTag" = 'LS-0003') EXECUTE FUNCTION seed_failure_fixture()`,
    );
    try {
      await expect(seedInventory(SYSTEM_ACTOR, { reset: true })).rejects.toThrow();
      expect(await db.item.count()).toBe(35);
      expect(
        await db.custodyEvent.findMany({ select: { id: true }, orderBy: { id: 'asc' } }),
      ).toEqual(before);
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER seed_failure_fixture ON "Item"');
      await db.$executeRawUnsafe('DROP FUNCTION seed_failure_fixture()');
    }
  });
  it('all seeded photos have credits and are local WebP files', async () => {
    const models = await db.model.findMany();
    expect(models).toHaveLength(13);
    for (const item of models) {
      expect(item.photoCredit).toMatch(/CC BY|Public domain/);
      const bytes = await readFile(`public${item.photoUrl}`);
      expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
      expect(bytes.subarray(8, 12).toString()).toBe('WEBP');
    }
  });
});
