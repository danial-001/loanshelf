import { z } from 'zod';
import { db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import {
  assertKitPolicy,
  assertReservationPolicy,
  conditionRank,
  KIT_MAX_ITEMS,
  nextWindowForKit,
  type Interval,
} from '@/domain/booking';
import { DomainError, type KitConflict } from '@/domain/errors';
import { idSchema } from '@/lib/schemas';
import { activeBookingCount, createBooking, newBookingCode, settleBooking } from './reservations';
import {
  event,
  lockBorrower,
  lockItem,
  mutation,
  nowFor,
  type ServiceContext,
  type Tx,
} from './context';

const kitSchema = z
  .object({
    modelIds: z.array(idSchema).min(1).max(KIT_MAX_ITEMS),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
  })
  .refine((v) => +v.endsAt > +v.startsAt, {
    message: 'Return must be after pickup.',
    path: ['endsAt'],
  });
export const bookingCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^BK-[A-Z0-9]{5}$/, 'Use a booking code such as BK-7Q4MX.');

const LIVE = ['BOOKED', 'CHECKED_OUT'] as const;
const bookingInclude = {
  user: { select: { id: true, name: true } },
  reservations: {
    orderBy: { startsAt: 'asc' },
    include: {
      item: { include: { model: { include: { category: true } }, location: true } },
      loan: { select: { id: true, dueAt: true, returnedAt: true, checkedOutAt: true } },
    },
  },
} satisfies Prisma.BookingInclude;
export type BookingDetail = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

/** Thrown inside the transaction when a model has no unit free for the window. */
class NoFreeUnit extends Error {
  constructor(public readonly modelId: string) {
    super('No free unit');
  }
}

/** Free, bookable units of a model for a window, best condition first. */
async function freeUnits(tx: Tx | typeof db, modelId: string, window: Interval, now: Date) {
  const units = await tx.item.findMany({
    where: {
      modelId,
      state: 'ACTIVE',
      // A unit that is overdue is physically out even though its booked range has ended.
      loans: { none: { returnedAt: null, dueAt: { lt: now } } },
      reservations: {
        none: {
          status: { in: [...LIVE] },
          startsAt: { lt: window.endsAt },
          endsAt: { gt: window.startsAt },
        },
      },
    },
    select: { id: true, assetTag: true, currentCondition: true },
  });
  return units.sort(
    (a, b) =>
      conditionRank[a.currentCondition] - conditionRank[b.currentCondition] ||
      a.assetTag.localeCompare(b.assetTag),
  );
}

/** One section of "My bookings" for a booking, from its reservations and loans. */
export function bookingSection(booking: BookingDetail, now: Date) {
  if (booking.status === 'CANCELLED') return 'Cancelled' as const;
  const live = booking.reservations.filter(
    (r) => r.status === 'BOOKED' || r.status === 'CHECKED_OUT',
  );
  if (live.some((r) => r.status === 'CHECKED_OUT')) return 'Now' as const;
  if (live.length && +booking.endsAt > +now) return 'Upcoming' as const;
  return 'Past' as const;
}

export function bookingServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;

  async function explainConflict(modelIds: string[], window: Interval, blocked?: string) {
    const now = nowFor(context);
    const models = await reader.model.findMany({
      where: { id: { in: modelIds } },
      select: { id: true, name: true, categoryId: true },
    });
    let modelId = blocked;
    if (!modelId)
      for (const m of models)
        if ((await freeUnits(reader, m.id, window, now)).length === 0) {
          modelId = m.id;
          break;
        }
    const model = models.find((m) => m.id === modelId) ?? models[0];
    const siblings = await reader.model.findMany({
      where: { categoryId: model.categoryId, id: { notIn: modelIds } },
      select: { id: true, slug: true, name: true },
      orderBy: { name: 'asc' },
    });
    const alternatives: KitConflict['alternatives'] = [];
    for (const s of siblings) {
      const free = (await freeUnits(reader, s.id, window, now)).length;
      if (free) alternatives.push({ slug: s.slug, name: s.name, freeUnits: free });
      if (alternatives.length === 3) break;
    }
    const perModel: Interval[][][] = [];
    for (const id of modelIds) {
      const units = await reader.item.findMany({
        where: { modelId: id, state: 'ACTIVE' },
        select: {
          reservations: {
            where: { status: { in: [...LIVE] }, endsAt: { gt: window.startsAt } },
            select: { startsAt: true, endsAt: true },
          },
        },
      });
      perModel.push(units.map((u) => u.reservations));
    }
    let nextWindow: KitConflict['nextWindow'] = null;
    try {
      nextWindow = nextWindowForKit(window.startsAt, +window.endsAt - +window.startsAt, perModel);
    } catch {
      nextWindow = null;
    }
    return new DomainError(
      'RESERVATION_CONFLICT',
      `${model.name} was booked by someone else for these dates.`,
      nextWindow ?? undefined,
      { modelId: model.id, modelName: model.name, alternatives, nextWindow },
    );
  }

  return {
    /**
     * Book several models for one window, all or nothing. For each model the best free unit
     * is chosen and reserved; the exclusion constraint guards every row. If another request
     * takes a chosen unit first (23P01), the whole kit rolls back and is retried with a fresh
     * pick, because another unit of the same model may still be free.
     */
    async createKit(actor: Actor, input: unknown) {
      assertCan(actor, 'bookings.create');
      const data = kitSchema.parse(input);
      assertKitPolicy(data.modelIds);
      const window = { startsAt: data.startsAt, endsAt: data.endsAt };
      for (let attempt = 1; ; attempt++) {
        try {
          return await mutation(context, actor, 'bookings.create', undefined, async (tx) => {
            await lockBorrower(tx, actor.id);
            const now = nowFor(context);
            assertReservationPolicy(window, now, await activeBookingCount(tx, actor.id, now));
            const booking = await tx.booking.create({
              data: {
                code: await newBookingCode(tx),
                userId: actor.id,
                ...window,
                createdAt: now,
              },
            });
            for (const modelId of data.modelIds) {
              const [unit] = await freeUnits(tx, modelId, window, now);
              if (!unit) throw new NoFreeUnit(modelId);
              await lockItem(tx, unit.id);
              const reservation = await createBooking(
                tx,
                actor.id,
                unit.id,
                window.startsAt,
                window.endsAt,
                now,
                booking.id,
              );
              await event(
                tx,
                {
                  itemId: unit.id,
                  actorId: actor.id,
                  subjectUserId: actor.id,
                  reservationId: reservation.id,
                  type: 'RESERVED',
                  data: {
                    startsAt: window.startsAt.toISOString(),
                    endsAt: window.endsAt.toISOString(),
                    booking: booking.code,
                  },
                },
                now,
              );
            }
            return tx.booking.findUniqueOrThrow({
              where: { id: booking.id },
              include: bookingInclude,
            });
          });
        } catch (error) {
          if (error instanceof NoFreeUnit)
            throw await explainConflict(data.modelIds, window, error.modelId);
          const raced = error instanceof DomainError && error.code === 'RESERVATION_CONFLICT';
          if (raced && !context.tx && attempt < 3) continue;
          if (raced && !context.tx) throw await explainConflict(data.modelIds, window);
          throw error;
        }
      }
    },

    async cancel(actor: Actor, input: unknown) {
      assertCan(actor, 'bookings.read');
      const code = bookingCodeSchema.parse(input);
      return mutation(context, actor, 'bookings.cancel', undefined, async (tx) => {
        const booking = await tx.booking.findUnique({ where: { code } });
        if (!booking || (actor.role !== 'MANAGER' && booking.userId !== actor.id))
          throw new DomainError('NOT_FOUND', 'That booking could not be found.');
        await lockBorrower(tx, booking.userId);
        const now = nowFor(context);
        const rows = await tx.reservation.findMany({ where: { bookingId: booking.id } });
        if (booking.status !== 'ACTIVE' || rows.some((r) => r.status === 'CHECKED_OUT'))
          throw new DomainError(
            'INVALID_STATE',
            'Only a booking that has not been picked up can be cancelled.',
          );
        for (const r of rows.filter((x) => x.status === 'BOOKED')) {
          await lockItem(tx, r.itemId);
          await tx.reservation.update({ where: { id: r.id }, data: { status: 'CANCELLED' } });
          await event(
            tx,
            {
              itemId: r.itemId,
              actorId: actor.id,
              subjectUserId: booking.userId,
              reservationId: r.id,
              type: 'RESERVATION_CANCELLED',
              data: { booking: code },
            },
            now,
          );
        }
        await settleBooking(tx, booking.id);
        return tx.booking.findUniqueOrThrow({ where: { id: booking.id }, include: bookingInclude });
      });
    },

    /** Borrowers see only their own bookings; another borrower's code reads as not found. */
    async getByCode(actor: Actor, input: unknown) {
      assertCan(actor, 'bookings.read');
      const code = bookingCodeSchema.parse(input);
      const booking = await reader.booking.findUnique({ where: { code }, include: bookingInclude });
      if (!booking || (actor.role !== 'MANAGER' && booking.userId !== actor.id))
        throw new DomainError('NOT_FOUND', 'That booking could not be found.');
      return { ...booking, section: bookingSection(booking, nowFor(context)) };
    },

    async listMine(actor: Actor) {
      assertCan(actor, 'bookings.read');
      const rows = await reader.booking.findMany({
        where: { userId: actor.id },
        include: bookingInclude,
        orderBy: { startsAt: 'desc' },
      });
      const now = nowFor(context);
      return rows.map((b) => ({ ...b, section: bookingSection(b, now) }));
    },

    /** Bookings still holding equipment or a future window (the nav badge). */
    async activeCount(actor: Actor) {
      assertCan(actor, 'bookings.read');
      return reader.booking.count({
        where: { userId: actor.id, status: 'ACTIVE', endsAt: { gt: nowFor(context) } },
      });
    },

    /** The borrower's next booking that still has something to collect. */
    async nextPickup(actor: Actor) {
      assertCan(actor, 'bookings.read');
      const now = nowFor(context);
      return reader.booking.findFirst({
        where: {
          userId: actor.id,
          status: 'ACTIVE',
          endsAt: { gt: now },
          reservations: { some: { status: 'BOOKED' } },
        },
        include: bookingInclude,
        orderBy: { startsAt: 'asc' },
      });
    },
  };
}
export const bookings = bookingServices();
