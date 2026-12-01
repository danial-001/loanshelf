import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { assertReservationPolicy, nextWindow } from '@/domain/booking';
import { DomainError } from '@/domain/errors';
import { idSchema, reservationSchema } from '@/lib/schemas';
import {
  event,
  lockBorrower,
  lockItem,
  mutation,
  nowFor,
  type ServiceContext,
  type Tx,
} from './context';
const CODE_ALPHABET = 'ACDEFGHJKMNPQRTVWXY34679';
/** Short human-readable pass code, e.g. BK-7Q4MX. Unique index guards collisions. */
export async function newBookingCode(tx: Tx) {
  for (let attempt = 0; attempt < 8; attempt++) {
    let code = 'BK-';
    for (let i = 0; i < 5; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!(await tx.booking.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new Error('Could not allocate a booking code.');
}
/** Bookings that still hold equipment or a future window count toward the limit. */
export async function activeBookingCount(tx: Tx, userId: string, now: Date) {
  return tx.booking.count({
    where: {
      userId,
      status: 'ACTIVE',
      OR: [{ endsAt: { gt: now } }, { reservations: { some: { status: 'CHECKED_OUT' } } }],
    },
  });
}
/** Mark a booking COMPLETED or CANCELLED once none of its reservations is live. */
export async function settleBooking(tx: Tx, bookingId: string | null) {
  if (!bookingId) return;
  const rows = await tx.reservation.findMany({ where: { bookingId }, select: { status: true } });
  if (rows.some((r) => r.status === 'BOOKED' || r.status === 'CHECKED_OUT')) return;
  await tx.booking.update({
    where: { id: bookingId },
    data: { status: rows.some((r) => r.status === 'COMPLETED') ? 'COMPLETED' : 'CANCELLED' },
  });
}
/**
 * Reserve one unit. Without a bookingId this is a one-item booking: the booking limit and
 * window policy are checked and a Booking row is created. Kits pass their own bookingId.
 */
export async function createBooking(
  tx: Tx,
  userId: string,
  itemId: string,
  startsAt: Date,
  endsAt: Date,
  now: Date,
  bookingId?: string,
) {
  const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
  if (item.state !== 'ACTIVE') throw new DomainError('ITEM_UNAVAILABLE');
  if (!bookingId) {
    assertReservationPolicy({ startsAt, endsAt }, now, await activeBookingCount(tx, userId, now));
    const booking = await tx.booking.create({
      data: { code: await newBookingCode(tx), userId, startsAt, endsAt, createdAt: now },
    });
    bookingId = booking.id;
  }
  return tx.reservation.create({ data: { itemId, userId, startsAt, endsAt, bookingId } });
}
export function reservationServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;
  return {
    async create(actor: Actor, input: unknown) {
      assertCan(actor, 'reservations.create');
      const data = reservationSchema.parse(input);
      try {
        return await mutation(context, actor, 'reservations.create', data.itemId, async (tx) => {
          await lockBorrower(tx, actor.id);
          await lockItem(tx, data.itemId);
          const now = nowFor(context);
          const booking = await createBooking(
            tx,
            actor.id,
            data.itemId,
            data.startsAt,
            data.endsAt,
            now,
          );
          await event(
            tx,
            {
              itemId: data.itemId,
              actorId: actor.id,
              subjectUserId: actor.id,
              reservationId: booking.id,
              type: 'RESERVED',
              data: { startsAt: data.startsAt.toISOString(), endsAt: data.endsAt.toISOString() },
            },
            now,
          );
          return booking;
        });
      } catch (error) {
        if (!(error instanceof DomainError) || error.code !== 'RESERVATION_CONFLICT' || context.tx)
          throw error;
        const occupied = await reader.reservation.findMany({
          where: {
            itemId: data.itemId,
            status: { in: ['BOOKED', 'CHECKED_OUT'] },
            endsAt: { gt: data.startsAt },
          },
          select: { startsAt: true, endsAt: true },
        });
        throw new DomainError(
          'RESERVATION_CONFLICT',
          undefined,
          nextWindow(data.startsAt, +data.endsAt - +data.startsAt, occupied),
        );
      }
    },
    async cancel(actor: Actor, input: unknown) {
      assertCan(actor, 'reservations.read');
      const id = idSchema.parse(input);
      return mutation(context, actor, 'reservations.cancel', undefined, async (tx) => {
        const original = await tx.reservation.findUniqueOrThrow({ where: { id } });
        assertCan(actor, 'reservations.cancel', original);
        await lockBorrower(tx, original.userId);
        await lockItem(tx, original.itemId);
        const booking = await tx.reservation.findUniqueOrThrow({ where: { id } });
        if (booking.status !== 'BOOKED' || +booking.endsAt <= +nowFor(context))
          throw new DomainError('INVALID_STATE');
        const result = await tx.reservation.update({
          where: { id },
          data: { status: 'CANCELLED' },
        });
        await settleBooking(tx, booking.bookingId);
        await event(
          tx,
          {
            itemId: booking.itemId,
            actorId: actor.id,
            subjectUserId: booking.userId,
            reservationId: id,
            type: 'RESERVATION_CANCELLED',
            data: {},
          },
          nowFor(context),
        );
        return result;
      });
    },
    async listForItem(actor: Actor, input: unknown) {
      assertCan(actor, 'reservations.read');
      const itemId = idSchema.parse(input);
      const rows = await reader.reservation.findMany({
        where: {
          itemId,
          status: { in: ['BOOKED', 'CHECKED_OUT'] },
          endsAt: { gt: nowFor(context) },
        },
        include: { user: { select: { name: true } } },
        orderBy: { startsAt: 'asc' },
      });
      return rows.map((r) => ({
        id: actor.role === 'MANAGER' || r.userId === actor.id ? r.id : null,
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        status: r.status,
        mine: r.userId === actor.id,
        name: actor.role === 'MANAGER' || r.userId === actor.id ? r.user.name : 'Another borrower',
      }));
    },
    async listMine(actor: Actor) {
      assertCan(actor, 'loans.mine');
      const rows = await reader.reservation.findMany({
        where: { userId: actor.id },
        include: {
          item: { select: { assetTag: true, model: { select: { name: true, photoUrl: true } } } },
          loan: true,
        },
        orderBy: { startsAt: 'desc' },
      });
      const now = +nowFor(context);
      return rows.map(({ item, ...row }) => ({
        ...row,
        item: { assetTag: item.assetTag, name: item.model.name, photoUrl: item.model.photoUrl },
        section:
          row.loan && !row.loan.returnedAt
            ? ('Now' as const)
            : row.status === 'BOOKED' && +row.endsAt > now
              ? ('Upcoming' as const)
              : ('Past' as const),
        overdue: !!row.loan && !row.loan.returnedAt && +row.loan.dueAt < now,
      }));
    },
    async nextFreeWindow(actor: Actor, input: unknown) {
      assertCan(actor, 'items.read');
      const { itemId, startsAt, duration } = z
        .object({
          itemId: idSchema,
          startsAt: z.coerce.date(),
          duration: z
            .number()
            .positive()
            .max(14 * 86400000),
        })
        .parse(input);
      const bookings = await reader.reservation.findMany({
        where: { itemId, status: { in: ['BOOKED', 'CHECKED_OUT'] }, endsAt: { gt: startsAt } },
        select: { startsAt: true, endsAt: true },
        orderBy: { startsAt: 'asc' },
      });
      return nextWindow(startsAt, duration, bookings);
    },
  };
}
export const reservations = reservationServices();
