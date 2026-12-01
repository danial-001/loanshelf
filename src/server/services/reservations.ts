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
export async function createBooking(
  tx: Tx,
  userId: string,
  itemId: string,
  startsAt: Date,
  endsAt: Date,
  now: Date,
) {
  const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
  if (item.state !== 'ACTIVE') throw new DomainError('ITEM_UNAVAILABLE');
  const count = await tx.reservation.count({
    where: { userId, OR: [{ status: 'CHECKED_OUT' }, { status: 'BOOKED', endsAt: { gt: now } }] },
  });
  assertReservationPolicy({ startsAt, endsAt }, now, count);
  return tx.reservation.create({ data: { itemId, userId, startsAt, endsAt } });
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
        include: { item: { select: { assetTag: true, name: true, photoUrl: true } }, loan: true },
        orderBy: { startsAt: 'desc' },
      });
      const now = +nowFor(context);
      return rows.map((row) => ({
        ...row,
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
