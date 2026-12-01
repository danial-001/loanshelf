import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { fixture, rawReservation, sql } from './fixtures';
import { db } from '../../src/server/db/client';
import { databaseErrorInfo, mapDatabaseError } from '../../src/server/db/errors';
let f: Awaited<ReturnType<typeof fixture>>;
const start = new Date('2026-12-10T05:00:00Z'),
  end = new Date('2026-12-10T09:00:00Z');
beforeEach(async () => {
  f = await fixture();
});
afterAll(async () => {
  await db.$disconnect();
  await sql.end();
});
describe('Postgres owns the booking invariants', () => {
  it('I1: ten concurrent overlapping SQL inserts produce exactly one success', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => rawReservation(f.itemId, f.borrowerId, start, end)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected').map((r) => r.reason.code)).toEqual(
      Array(9).fill('23P01'),
    );
  });
  it('I1: half-open adjacency and inactive history remain legal', async () => {
    await rawReservation(f.itemId, f.borrowerId, start, end);
    await rawReservation(f.itemId, f.borrowerId, end, new Date(+end + 3600000));
    await rawReservation(f.itemId, f.borrowerId, start, end, 'CANCELLED');
    await rawReservation(f.itemId, f.borrowerId, start, end, 'COMPLETED');
    const rows = await sql.query(
      'SELECT lower_inc(period) AS lower, upper_inc(period) AS upper FROM "Reservation"',
    );
    expect(rows.rows.every((r) => r.lower && !r.upper)).toBe(true);
  });
  it('I2/I3: exactly one open loan and a required unique reservation FK', async () => {
    const a = await rawReservation(f.itemId, f.borrowerId, start, end);
    const b = await rawReservation(f.itemId, f.borrowerId, end, new Date(+end + 3600000));
    const insert = (reservationId: string) =>
      sql.query(
        'INSERT INTO "Loan" (id,"itemId","reservationId","borrowerId","checkedOutById","dueAt") VALUES ($1,$2,$3,$4,$5,$6)',
        [randomUUID(), f.itemId, reservationId, f.borrowerId, f.managerId, end],
      );
    const results = await Promise.allSettled([insert(a), insert(b)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failure = results.find((r) => r.status === 'rejected');
    expect(failure?.reason).toMatchObject({ code: '23505', constraint: 'loan_one_open_per_item' });
    await expect(insert(randomUUID())).rejects.toHaveProperty('code');
  });
  it('I4: ledger UPDATE and DELETE fail, including the actor', async () => {
    const id = randomUUID();
    await sql.query(
      'INSERT INTO "CustodyEvent" (id,"itemId",type,"actorId",data) VALUES ($1,$2,\'ITEM_CREATED\',$3,\'{}\')',
      [id, f.itemId, f.managerId],
    );
    await expect(
      sql.query('UPDATE "CustodyEvent" SET data=\'{"changed":true}\' WHERE id=$1', [id]),
    ).rejects.toHaveProperty('code', '55000');
    await expect(sql.query('DELETE FROM "CustodyEvent" WHERE id=$1', [id])).rejects.toHaveProperty(
      'code',
      '55000',
    );
    expect(
      (await sql.query('SELECT count(*)::int AS count FROM "CustodyEvent"')).rows[0].count,
    ).toBe(1);
  });
  it('I8: empty and inverted intervals are rejected at SQL level', async () => {
    await expect(rawReservation(f.itemId, f.borrowerId, start, start)).rejects.toHaveProperty(
      'code',
      '23514',
    );
    await expect(rawReservation(f.itemId, f.borrowerId, end, start)).rejects.toHaveProperty(
      'code',
      '22000',
    );
  });
  it('generated period cannot be assigned by a writer', async () => {
    await expect(
      sql.query(
        'INSERT INTO "Reservation" (id,"itemId","userId","startsAt","endsAt",period) VALUES ($1,$2,$3,$4,$5,\'empty\')',
        [randomUUID(), f.itemId, f.borrowerId, start, end],
      ),
    ).rejects.toHaveProperty('code', '428C9');
  });
  it('maps actual ORM and raw SQL exclusion errors from installed Prisma', async () => {
    await rawReservation(f.itemId, f.borrowerId, start, end);
    const data = { itemId: f.itemId, userId: f.borrowerId, startsAt: start, endsAt: end };
    for (const operation of [
      () => db.reservation.create({ data }),
      () =>
        db.$executeRaw`INSERT INTO "Reservation" (id,"itemId","userId","startsAt","endsAt") VALUES (${randomUUID()}::uuid,${f.itemId}::uuid,${f.borrowerId}::uuid,${start},${end})`,
    ]) {
      const error: unknown = await operation().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      expect(databaseErrorInfo(error).code).toBe('23P01');
      expect(mapDatabaseError(error)).toHaveProperty('code', 'RESERVATION_CONFLICT');
    }
  });
  it('maps actual CHECK and open-loan unique errors, leaving unrelated unique errors alone', async () => {
    const invalid = await db.reservation
      .create({ data: { itemId: f.itemId, userId: f.borrowerId, startsAt: start, endsAt: start } })
      .catch((e: unknown) => e);
    expect(databaseErrorInfo(invalid).code).toBe('23514');
    expect(mapDatabaseError(invalid)).toHaveProperty('code', 'INVALID_INPUT');
    const a = await rawReservation(f.itemId, f.borrowerId, start, end);
    const b = await rawReservation(f.itemId, f.borrowerId, end, new Date(+end + 3600000));
    const loan = (reservationId: string) =>
      db.loan.create({
        data: {
          itemId: f.itemId,
          borrowerId: f.borrowerId,
          checkedOutById: f.managerId,
          reservationId,
          dueAt: end,
        },
      });
    await loan(a);
    const unique = await loan(b).catch((e: unknown) => e);
    expect(databaseErrorInfo(unique).code).toBe('23505');
    expect(databaseErrorInfo(unique).index).toBe('loan_one_open_per_item');
    expect(mapDatabaseError(unique)).toHaveProperty('code', 'OPEN_LOAN');
    const unrelated = await db.category
      .create({ data: { name: 'Duplicate', slug: 'cameras' } })
      .catch((e: unknown) => e);
    expect(databaseErrorInfo(unrelated).code).toBe('23505');
    expect(mapDatabaseError(unrelated)).toBe(unrelated);
  });
});
