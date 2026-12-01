import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { fixture, rawReservation, sql } from './fixtures';
import { db } from '../../src/server/db/client';
import { bookingServices } from '../../src/server/services/bookings';
import { catalogueServices } from '../../src/server/services/catalogue';
import { loanServices } from '../../src/server/services/loans';
import { deskServices } from '../../src/server/services/desk';
import { DomainError } from '../../src/domain/errors';
import type { UserActor } from '../../src/server/auth/policy';

let f: Awaited<ReturnType<typeof fixture>>, manager: UserActor, borrower: UserActor;
let clock: Date;
const context = { now: () => clock };
const bookings = bookingServices(context),
  catalogue = catalogueServices(context),
  loans = loanServices(context),
  desk = deskServices(context);
const HOUR = 3_600_000;

/** A second model ("tripod") with `count` units, plus extra units of the fixture camera. */
async function addInventory(cameraUnits: number, tripodUnits: number) {
  const tripodId = randomUUID();
  await sql.query(
    "INSERT INTO \"Model\" (id,slug,name,brand,\"modelName\",\"categoryId\",description,\"photoUrl\") VALUES ($1,'fixture-tripod','Fixture tripod','Lab','Tripod',$2,'A test tripod','/catalogue/gitzo-1541t.webp')",
    [tripodId, f.categoryId],
  );
  let n = 1;
  for (let i = 0; i < cameraUnits; i++)
    await sql.query(
      'INSERT INTO "Item" (id,"assetTag","modelId","locationId","updatedAt") VALUES ($1,$2,$3,$4,now())',
      [randomUUID(), `LS-01${String(++n).padStart(2, '0')}`, f.modelId, f.locationId],
    );
  for (let i = 0; i < tripodUnits; i++)
    await sql.query(
      'INSERT INTO "Item" (id,"assetTag","modelId","locationId","updatedAt") VALUES ($1,$2,$3,$4,now())',
      [randomUUID(), `LS-02${String(i + 1).padStart(2, '0')}`, tripodId, f.locationId],
    );
  return tripodId;
}
const window = () => ({ startsAt: new Date(+clock + HOUR), endsAt: new Date(+clock + 5 * HOUR) });
async function newBorrower() {
  const id = randomUUID();
  await sql.query(
    "INSERT INTO \"User\" (id,email,name,\"passwordHash\",role) VALUES ($1,$2,'Racer','x','BORROWER')",
    [id, `${id}@fixture.invalid`],
  );
  return { id, role: 'BORROWER' } as UserActor;
}

beforeEach(async () => {
  f = await fixture();
  manager = { id: f.managerId, role: 'MANAGER' };
  borrower = { id: f.borrowerId, role: 'BORROWER' };
  clock = new Date('2026-12-01T05:00:00Z');
});
afterAll(async () => {
  await db.$disconnect();
  await sql.end();
});

describe('kit bookings', () => {
  it('books every model of a kit in one booking with a pass code', async () => {
    const tripodId = await addInventory(0, 1);
    const kit = await bookings.createKit(borrower, {
      modelIds: [f.modelId, tripodId],
      ...window(),
    });
    expect(kit.code).toMatch(/^BK-[A-Z0-9]{5}$/);
    expect(kit.reservations).toHaveLength(2);
    expect(new Set(kit.reservations.map((r) => r.item.modelId))).toEqual(
      new Set([f.modelId, tripodId]),
    );
    const events = await db.custodyEvent.findMany({ where: { type: 'RESERVED' } });
    expect(events).toHaveLength(2);
  });

  it('is all or nothing: one model with no free unit books nothing', async () => {
    const tripodId = await addInventory(0, 1);
    const tripod = await db.item.findFirstOrThrow({ where: { modelId: tripodId } });
    await rawReservation(tripod.id, f.managerId, window().startsAt, window().endsAt);
    const error = await bookings
      .createKit(borrower, { modelIds: [f.modelId, tripodId], ...window() })
      .catch((e) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('RESERVATION_CONFLICT');
    expect(error.details.modelName).toBe('Fixture tripod');
    expect(error.details.nextWindow.startsAt).toEqual(window().endsAt);
    expect(await db.booking.count()).toBe(0);
    expect(await db.reservation.count({ where: { userId: f.borrowerId } })).toBe(0);
    expect(await db.custodyEvent.count()).toBe(0);
  });

  it('ten simultaneous kits for the last free unit: exactly one succeeds', async () => {
    const racers = await Promise.all(Array.from({ length: 10 }, newBorrower));
    const results = await Promise.allSettled(
      racers.map((r) => bookings.createKit(r, { modelIds: [f.modelId], ...window() })),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(failures).toHaveLength(9);
    for (const fail of failures) expect(fail.reason).toHaveProperty('code', 'RESERVATION_CONFLICT');
    expect(await db.reservation.count({ where: { status: 'BOOKED' } })).toBe(1);
    expect(await db.booking.count()).toBe(1);
  });

  it('assigns another free unit of the same model when one is taken', async () => {
    await addInventory(2, 0);
    const racers = await Promise.all(Array.from({ length: 3 }, newBorrower));
    const results = await Promise.all(
      racers.map((r) => bookings.createKit(r, { modelIds: [f.modelId], ...window() })),
    );
    const units = results.map((k) => k.reservations[0].itemId);
    expect(new Set(units).size).toBe(3);
  });

  it('suggests other free models in the same category on a conflict', async () => {
    await addInventory(0, 2);
    await rawReservation(f.itemId, f.managerId, window().startsAt, window().endsAt);
    const error = await bookings
      .createKit(borrower, { modelIds: [f.modelId], ...window() })
      .catch((e) => e);
    expect(error.details.alternatives).toEqual([
      { slug: 'fixture-tripod', name: 'Fixture tripod', freeUnits: 2 },
    ]);
  });

  it('rejects empty, duplicate and oversized kits, and borrowers over the booking limit', async () => {
    await expect(bookings.createKit(borrower, { modelIds: [], ...window() })).rejects.toThrow();
    await expect(
      bookings.createKit(borrower, { modelIds: [f.modelId, f.modelId], ...window() }),
    ).rejects.toHaveProperty('code', 'INVALID_INPUT');
    await addInventory(3, 0);
    for (let i = 0; i < 3; i++) {
      const start = new Date(+clock + (i + 1) * 10 * HOUR);
      await bookings.createKit(borrower, {
        modelIds: [f.modelId],
        startsAt: start,
        endsAt: new Date(+start + HOUR),
      });
    }
    await expect(
      bookings.createKit(borrower, { modelIds: [f.modelId], ...window() }),
    ).rejects.toHaveProperty('code', 'RESERVATION_LIMIT');
  });

  it('a borrower cannot read or cancel someone else’s booking; the owner can cancel', async () => {
    const kit = await bookings.createKit(borrower, { modelIds: [f.modelId], ...window() });
    const other = await newBorrower();
    await expect(bookings.getByCode(other, kit.code)).rejects.toHaveProperty('code', 'NOT_FOUND');
    await expect(bookings.cancel(other, kit.code)).rejects.toHaveProperty('code', 'NOT_FOUND');
    expect((await bookings.getByCode(manager, kit.code)).code).toBe(kit.code);
    const cancelled = await bookings.cancel(borrower, kit.code);
    expect(cancelled.status).toBe('CANCELLED');
    expect(await db.reservation.count({ where: { status: 'BOOKED' } })).toBe(0);
    await bookings.createKit(other, { modelIds: [f.modelId], ...window() });
  });

  it('returning every unit completes the booking', async () => {
    const kit = await bookings.createKit(borrower, { modelIds: [f.modelId], ...window() });
    const r = kit.reservations[0];
    const loan = await loans.checkOut(manager, {
      reservationId: r.id,
      dueAt: r.endsAt,
      condition: { grade: 'GOOD', notes: '' },
    });
    clock = new Date(+clock + HOUR);
    await loans.return(manager, { loanId: loan.id, grade: 'GOOD', notes: '' });
    expect((await db.booking.findUniqueOrThrow({ where: { id: kit.id } })).status).toBe(
      'COMPLETED',
    );
  });
});

describe('catalogue and desk views', () => {
  it('counts free units per model for a window and hides booked models with onlyFree', async () => {
    const tripodId = await addInventory(1, 1);
    const tripod = await db.item.findFirstOrThrow({ where: { modelId: tripodId } });
    await rawReservation(tripod.id, f.managerId, window().startsAt, window().endsAt);
    const { cards } = await catalogue.listModels(null, window());
    const camera = cards.find((c) => c.slug === 'fixture-camera')!;
    const tripodCard = cards.find((c) => c.slug === 'fixture-tripod')!;
    expect([camera.units, camera.freeUnits]).toEqual([2, 2]);
    expect(tripodCard.freeUnits).toBe(0);
    expect(tripodCard.nextFreeAt).toEqual(window().endsAt);
    const only = await catalogue.listModels(null, { ...window(), onlyFree: true });
    expect(only.cards.map((c) => c.slug)).toEqual(['fixture-camera']);
  });

  it('desk groups a kit into one agenda row and reports stats', async () => {
    const tripodId = await addInventory(0, 1);
    const kit = await bookings.createKit(borrower, {
      modelIds: [f.modelId, tripodId],
      ...window(),
    });
    const today = await desk.today(manager);
    const row = today.agenda.find((r) => r.code === kit.code)!;
    expect(row.kind).toBe('Pickup');
    expect(row.units).toHaveLength(2);
    expect(today.stats).toMatchObject({ outNow: 0, pickupsToday: 1, late: 0, inRepair: 0 });
  });
});
