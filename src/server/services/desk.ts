import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { env } from '@/lib/env';
import { labDayBounds } from '@/lib/time';
import { tagSchema } from '@/lib/schemas';
import { DomainError } from '@/domain/errors';
import { nowFor, type ServiceContext } from './context';
export function deskServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;
  return {
    async today(actor: Actor) {
      assertCan(actor, 'desk.read');
      const now = nowFor(context);
      const day = labDayBounds(now, env.LAB_TIMEZONE);
      const person = { select: { id: true, name: true } } as const;
      const [pickups, returns, overdue, maintenance] = await Promise.all([
        reader.reservation.findMany({
          where: { status: 'BOOKED', startsAt: { gte: day.startsAt, lt: day.endsAt } },
          include: { item: true, user: person },
          orderBy: { startsAt: 'asc' },
        }),
        reader.loan.findMany({
          where: { returnedAt: null, dueAt: { gte: day.startsAt, lt: day.endsAt } },
          include: { item: true, borrower: person },
          orderBy: { dueAt: 'asc' },
        }),
        reader.loan.findMany({
          where: { returnedAt: null, dueAt: { lt: now } },
          include: { item: true, borrower: person },
          orderBy: { dueAt: 'asc' },
        }),
        reader.item.findMany({ where: { state: 'MAINTENANCE' }, orderBy: { assetTag: 'asc' } }),
      ]);
      return { pickups, returns, overdue, maintenance };
    },
    async detail(actor: Actor, input: unknown) {
      assertCan(actor, 'desk.read');
      const tag = tagSchema.parse(input);
      const item = await reader.item.findUnique({
        where: { assetTag: tag },
        include: {
          location: true,
          category: true,
          loans: {
            where: { returnedAt: null },
            include: { borrower: { select: { id: true, name: true } } },
          },
          reservations: {
            where: { status: 'BOOKED', endsAt: { gt: nowFor(context) } },
            include: { user: { select: { id: true, name: true } } },
            orderBy: { startsAt: 'asc' },
          },
        },
      });
      if (!item) throw new DomainError('NOT_FOUND', `No item with tag ${tag}.`);
      return item;
    },
  };
}
export const desk = deskServices();
