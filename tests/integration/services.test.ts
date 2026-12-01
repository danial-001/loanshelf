import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { fixture, rawReservation, sql } from './fixtures';
import { db } from '../../src/server/db/client';
import { itemServices } from '../../src/server/services/items';
import { reservationServices } from '../../src/server/services/reservations';
import { loanServices } from '../../src/server/services/loans';
import { custodyServices } from '../../src/server/services/custody';
import { deskServices } from '../../src/server/services/desk';
import { userServices } from '../../src/server/services/users';
import { DomainError } from '../../src/domain/errors';
import type { UserActor } from '../../src/server/auth/policy';
let f: Awaited<ReturnType<typeof fixture>>, manager: UserActor, borrower: UserActor;
let clock: Date;
const context = { now: () => clock };
const items = itemServices(context),
  reservations = reservationServices(context),
  loans = loanServices(context),
  custody = custodyServices(context),
  desk = deskServices(context),
  users = userServices(context);
const condition = { grade: 'GOOD', notes: 'Lens and body inspected.' } as const;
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
const bookingInput = () => ({
  itemId: f.itemId,
  startsAt: new Date(+clock + 3600000),
  endsAt: new Date(+clock + 5 * 3600000),
});
const createItem = (assetTag: string) =>
  items.create(manager, {
    assetTag,
    name: 'Camera',
    brand: 'Lab',
    model: 'Camera',
    description: 'Fixture camera',
    categoryId: f.categoryId,
    locationId: f.locationId,
    photoUrl: '/catalogue/canon-eos-7d.webp',
  });
const walkUp = () => ({
  walkUp: { itemId: f.itemId, borrowerId: f.borrowerId },
  dueAt: new Date(+clock + 3600000),
  condition,
});
async function eventTypes() {
  return (await sql.query('SELECT type FROM "CustodyEvent" ORDER BY "occurredAt",ctid')).rows.map(
    (r) => r.type,
  );
}
describe('reservation services', () => {
  it('ten simultaneous overlapping service calls yield one booking, nine typed conflicts and one event', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => reservations.create(borrower, bookingInput())),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected').map((r) => r.reason.code)).toEqual(
      Array(9).fill('RESERVATION_CONFLICT'),
    );
    expect(await eventTypes()).toEqual(['RESERVED']);
  });
  it('accepts adjacent bookings, suggests the next gap and filters availability', async () => {
    const a = bookingInput();
    await reservations.create(borrower, a);
    await reservations.create(borrower, {
      ...a,
      startsAt: a.endsAt,
      endsAt: new Date(+a.endsAt + 3600000),
    });
    const next = await reservations.nextFreeWindow(null, {
      itemId: f.itemId,
      startsAt: a.startsAt,
      duration: 3600000,
    });
    expect(+next.startsAt).toBe(+a.endsAt + 3600000);
    expect(await items.list(null, { startsAt: a.startsAt, endsAt: a.endsAt })).toHaveLength(0);
    expect(await items.list(null, { startsAt: next.startsAt, endsAt: next.endsAt })).toHaveLength(
      1,
    );
  });
  it('locks the borrower across different items to enforce the cap under concurrency', async () => {
    const more = await Promise.all(['LS-0002', 'LS-0003', 'LS-0004'].map(createItem));
    const results = await Promise.allSettled(
      [f.itemId, ...more.map((i) => i.id)].map((itemId) =>
        reservations.create(borrower, { ...bookingInput(), itemId }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter((r) => r.status === 'rejected')[0].reason).toHaveProperty(
      'code',
      'RESERVATION_LIMIT',
    );
  });
  it('cancellation checks ownership, writes once, and frees the slot', async () => {
    const reservation = await reservations.create(borrower, bookingInput());
    const other = { ...borrower, id: randomUUID() };
    await expect(reservations.cancel(other, reservation.id)).rejects.toHaveProperty(
      'code',
      'FORBIDDEN',
    );
    await reservations.cancel(borrower, reservation.id);
    await expect(reservations.cancel(borrower, reservation.id)).rejects.toHaveProperty(
      'code',
      'INVALID_STATE',
    );
    await reservations.create(borrower, bookingInput());
    expect(await eventTypes()).toEqual(['RESERVED', 'RESERVATION_CANCELLED', 'RESERVED']);
  });
  it('does not expose another borrower in item bookings or timeline', async () => {
    await reservations.create(borrower, bookingInput());
    const second = await users.signup(null, {
      name: 'Private Other',
      email: 'private@fixture.invalid',
      password: 'Fictional-pass-123',
    });
    const actor: UserActor = second.user;
    const publicView = await reservations.listForItem(actor, f.itemId);
    expect(publicView[0]).toMatchObject({ id: null, name: 'Another borrower' });
    const timeline = await custody.timelineForItem(actor, f.itemId);
    expect(JSON.stringify(timeline)).not.toContain('Fixture Borrower');
    expect(timeline[0]).toMatchObject({ actor: 'Another borrower', subject: 'Another borrower' });
    expect((await custody.timelineForItem(manager, f.itemId))[0].subject).toBe('Fixture Borrower');
    expect(await reservations.listMine(actor)).toHaveLength(0);
    expect(await reservations.listMine(borrower)).toHaveLength(1);
  });
});
describe('loans and custody transactions', () => {
  it('two simultaneous checkouts produce one loan with exactly three walk-up events', async () => {
    const results = await Promise.allSettled([
      loans.checkOut(manager, walkUp()),
      loans.checkOut(manager, walkUp()),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')?.reason).toHaveProperty(
      'code',
      'OPEN_LOAN',
    );
    expect(await eventTypes()).toEqual(['RESERVED', 'CHECKED_OUT', 'CONDITION_RECORDED']);
    expect((await sql.query('SELECT count(*)::int count FROM "Loan"')).rows[0].count).toBe(1);
  });
  it('a walk-up cannot overlap a booking, and failure leaves no loan/report/event', async () => {
    const input = bookingInput();
    await reservations.create(borrower, input);
    await expect(
      loans.checkOut(manager, { ...walkUp(), dueAt: input.endsAt }),
    ).rejects.toHaveProperty('code', 'RESERVATION_CONFLICT');
    expect((await sql.query('SELECT count(*)::int count FROM "Loan"')).rows[0].count).toBe(0);
    expect(
      (await sql.query('SELECT count(*)::int count FROM "ConditionReport"')).rows[0].count,
    ).toBe(0);
    expect(await eventTypes()).toEqual(['RESERVED']);
  });
  it('allows early pickup when the unit is free, then refuses a duplicate checkout', async () => {
    const booking = await reservations.create(borrower, bookingInput());
    const input = { reservationId: booking.id, dueAt: booking.endsAt, condition };
    await loans.checkOut(manager, input);
    const moved = await db.reservation.findUniqueOrThrow({ where: { id: booking.id } });
    expect(+moved.startsAt).toBe(+clock);
    await expect(loans.checkOut(manager, input)).rejects.toHaveProperty('code', 'OPEN_LOAN');
    expect(await eventTypes()).toEqual(['RESERVED', 'CHECKED_OUT', 'CONDITION_RECORDED']);
  });
  it('the database refuses an early pickup that would overlap someone else', async () => {
    const later = await reservations.create(borrower, {
      ...bookingInput(),
      startsAt: new Date(+clock + 3 * 3600000),
      endsAt: new Date(+clock + 6 * 3600000),
    });
    await rawReservation(
      f.itemId,
      f.managerId,
      new Date(+clock + 3600000),
      new Date(+clock + 2 * 3600000),
    );
    await expect(
      loans.checkOut(manager, { reservationId: later.id, dueAt: later.endsAt, condition }),
    ).rejects.toHaveProperty('code', 'RESERVATION_CONFLICT');
    expect(await db.loan.count()).toBe(0);
  });
  it('early return frees the window; damaged return creates maintenance and exact events', async () => {
    const loan = await loans.checkOut(manager, walkUp());
    clock = new Date(+clock + 60000);
    await loans.return(manager, { loanId: loan.id, grade: 'DAMAGED', notes: 'Cracked screen.' });
    const item = await items.getByTag(null, 'LS-0001');
    expect(item.state).toBe('MAINTENANCE');
    expect(item.currentCondition).toBe('DAMAGED');
    const booking = await db.reservation.findUniqueOrThrow({ where: { id: loan.reservationId } });
    expect(booking.status).toBe('COMPLETED');
    expect(+booking.endsAt).toBe(+clock);
    expect(await eventTypes()).toEqual([
      'RESERVED',
      'CHECKED_OUT',
      'CONDITION_RECORDED',
      'RETURNED',
      'CONDITION_RECORDED',
      'MAINTENANCE_STARTED',
    ]);
    await expect(reservations.create(borrower, bookingInput())).rejects.toHaveProperty(
      'code',
      'ITEM_UNAVAILABLE',
    );
    await expect(loans.checkOut(manager, walkUp())).rejects.toHaveProperty(
      'code',
      'ITEM_UNAVAILABLE',
    );
    await items.setMaintenance(manager, { itemId: f.itemId, maintenance: false });
    await reservations.create(borrower, { ...bookingInput(), startsAt: clock });
  });
  it('an immediate return preserves positive duration and still frees availability', async () => {
    const loan = await loans.checkOut(manager, walkUp());
    await loans.return(manager, { loanId: loan.id, ...condition });
    expect(await items.list(null, { startsAt: clock, endsAt: loan.dueAt })).toHaveLength(1);
    await expect(loans.return(manager, { loanId: loan.id, ...condition })).rejects.toHaveProperty(
      'code',
      'INVALID_STATE',
    );
  });
  it('overdue custody blocks the next pickup even when its booked time has started', async () => {
    await loans.checkOut(manager, walkUp());
    const due = new Date(+clock + 3600000);
    const next = await reservations.create(borrower, {
      itemId: f.itemId,
      startsAt: due,
      endsAt: new Date(+due + 3600000),
    });
    clock = new Date(+due + 1);
    await expect(
      loans.checkOut(manager, { reservationId: next.id, dueAt: next.endsAt, condition }),
    ).rejects.toHaveProperty('code', 'OPEN_LOAN');
    expect(await loans.listOverdue(manager)).toHaveLength(1);
    expect((await desk.today(manager)).overdue).toHaveLength(1);
  });
  it('a failure after reservation/event writes rolls back every row', async () => {
    const before = await eventTypes();
    await expect(
      db.$transaction(async (tx) => {
        await reservationServices({ ...context, tx }).create(borrower, bookingInput());
        throw new DomainError('INVALID_STATE', 'Forced failure after writing an event');
      }),
    ).rejects.toHaveProperty('code', 'INVALID_STATE');
    expect(await db.reservation.count()).toBe(0);
    expect(await eventTypes()).toEqual(before);
  });
});
describe('items, authorization and desk', () => {
  it('item create/update/maintenance/retire each write their expected event', async () => {
    const item = await createItem('LS-0002');
    await items.update(manager, { ...item, id: item.id, description: 'Updated description' });
    await items.setMaintenance(manager, { itemId: item.id, maintenance: true });
    await items.setMaintenance(manager, { itemId: item.id, maintenance: false });
    await items.retire(manager, item.id);
    expect(await eventTypes()).toEqual([
      'ITEM_CREATED',
      'ITEM_UPDATED',
      'MAINTENANCE_STARTED',
      'MAINTENANCE_ENDED',
      'ITEM_UPDATED',
    ]);
    await expect(
      reservations.create(borrower, { ...bookingInput(), itemId: item.id }),
    ).rejects.toHaveProperty('code', 'ITEM_UNAVAILABLE');
    await expect(
      loans.checkOut(manager, {
        ...walkUp(),
        walkUp: { itemId: item.id, borrowerId: f.borrowerId },
      }),
    ).rejects.toHaveProperty('code', 'ITEM_UNAVAILABLE');
    expect(await items.list(null, { search: 'LS-0002' })).toHaveLength(0);
  });
  it('all manager services reject a borrower before parsing or querying', async () => {
    const calls = [
      () => items.create(borrower, {}),
      () => items.update(borrower, {}),
      () => items.setMaintenance(borrower, {}),
      () => items.retire(borrower, f.itemId),
      () => loans.checkOut(borrower, {}),
      () => loans.return(borrower, {}),
      () => loans.listOverdue(borrower),
      () => desk.today(borrower),
      () => desk.detail(borrower, 'LS-0001'),
      () => users.borrowers(borrower),
    ];
    for (const call of calls) await expect(call()).rejects.toHaveProperty('code', 'FORBIDDEN');
    expect(await eventTypes()).toEqual([]);
    await expect(reservations.create(null, bookingInput())).rejects.toHaveProperty(
      'code',
      'UNAUTHENTICATED',
    );
    await expect(custody.timelineForItem(null, f.itemId)).rejects.toHaveProperty(
      'code',
      'UNAUTHENTICATED',
    );
  });
  it('desk uses lab midnight and exposes only manager-authorized detail/options', async () => {
    await rawReservation(
      f.itemId,
      f.borrowerId,
      new Date('2026-11-30T19:15:00Z'),
      new Date('2026-12-01T18:00:00Z'),
    );
    const result = await desk.today(manager);
    expect(result.pickups).toHaveLength(1);
    expect((await desk.detail(manager, 'LS-0001')).reservations).toHaveLength(1);
    expect((await items.options(null)).categories).toHaveLength(1);
    await expect(items.getByTag(null, 'LS-9999')).rejects.toHaveProperty('code', 'NOT_FOUND');
    expect(await items.list(null, { search: 'fixture', category: 'cameras' })).toHaveLength(1);
  });
  it('maintenance/retirement cannot erase an open loan or booked commitment', async () => {
    await reservations.create(borrower, bookingInput());
    await expect(items.retire(manager, f.itemId)).rejects.toHaveProperty('code', 'INVALID_STATE');
    clock = new Date(+clock + 3600000);
    const reservation = (await reservations.listMine(borrower))[0];
    await loans.checkOut(manager, {
      reservationId: reservation.id,
      dueAt: reservation.endsAt,
      condition,
    });
    await expect(
      items.setMaintenance(manager, { itemId: f.itemId, maintenance: true }),
    ).rejects.toHaveProperty('code', 'OPEN_LOAN');
    await expect(items.retire(manager, f.itemId)).rejects.toHaveProperty('code', 'OPEN_LOAN');
  });
});
