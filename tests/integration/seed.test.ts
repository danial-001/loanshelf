import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../../src/server/db/client';
import { seedDemo } from '../../src/server/services/demo';
import { SYSTEM_ACTOR } from '../../src/server/auth/policy';
import { readFile } from 'node:fs/promises';
describe('fictional demo seed', () => {
  afterAll(() => db.$disconnect());
  it('resets atomically to expected counts, history and valid booking ranges; seed is idempotent', async () => {
    await expect(seedDemo(null, { reset: true })).rejects.toHaveProperty('code', 'UNAUTHENTICATED');
    expect(await seedDemo(SYSTEM_ACTOR, { reset: true })).toMatchObject({
      seeded: true,
      items: 35,
      models: 13,
      people: 9,
    });
    expect(await db.category.count()).toBe(6);
    expect(await db.user.count({ where: { role: 'MANAGER' } })).toBe(2);
    expect(await db.user.count({ where: { role: 'BORROWER', isDemo: true } })).toBe(7);
    expect(await db.model.count()).toBe(13);
    expect(await db.booking.count({ where: { status: 'ACTIVE' } })).toBe(7);
    expect(await db.reservation.count({ where: { bookingId: null } })).toBe(0);
    expect(await db.loan.count({ where: { returnedAt: null } })).toBe(3);
    expect(await db.loan.count({ where: { returnedAt: null, dueAt: { lt: new Date() } } })).toBe(1);
    expect(
      await db.item.count({ where: { state: 'MAINTENANCE', currentCondition: 'DAMAGED' } }),
    ).toBe(2);
    expect(await db.conditionReport.count({ where: { kind: 'RETURN' } })).toBe(25);
    const events = await db.custodyEvent.count();
    expect(events).toBe(176);
    const invalid = await db.$queryRaw<
      { count: bigint }[]
    >`SELECT count(*) FROM "Reservation" WHERE "endsAt" <= "startsAt"`;
    expect(Number(invalid[0].count)).toBe(0);
    expect(await seedDemo(SYSTEM_ACTOR)).toEqual({ seeded: false });
    expect(await db.item.count()).toBe(35);
    expect(await db.custodyEvent.count()).toBe(events);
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
      await expect(seedDemo(SYSTEM_ACTOR, { reset: true })).rejects.toThrow();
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
