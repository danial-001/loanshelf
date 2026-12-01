import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { env } from '@/lib/env';
import { labDayBounds } from '@/lib/time';
import { tagSchema } from '@/lib/schemas';
import { DomainError } from '@/domain/errors';
import { nowFor, type ServiceContext } from './context';

type AgendaUnit = { assetTag: string; name: string; photoUrl: string; category: string };
export type AgendaRow = {
  key: string;
  kind: 'Pickup' | 'Return' | 'Late';
  at: Date;
  who: { id: string; name: string };
  code: string | null;
  units: AgendaUnit[];
};

export function deskServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;
  return {
    async today(actor: Actor) {
      assertCan(actor, 'desk.read');
      const now = nowFor(context);
      const day = labDayBounds(now, env.LAB_TIMEZONE);
      const person = { select: { id: true, name: true } } as const;
      const unit = { include: { model: { include: { category: true } } } } as const;
      const booking = { select: { code: true } } as const;
      const [pickups, returns, overdue, maintenance, outNow] = await Promise.all([
        reader.reservation.findMany({
          where: { status: 'BOOKED', startsAt: { gte: day.startsAt, lt: day.endsAt } },
          include: { item: unit, user: person, booking },
          orderBy: { startsAt: 'asc' },
        }),
        reader.loan.findMany({
          where: { returnedAt: null, dueAt: { gte: now, lt: day.endsAt } },
          include: { item: unit, borrower: person, reservation: { select: { booking } } },
          orderBy: { dueAt: 'asc' },
        }),
        reader.loan.findMany({
          where: { returnedAt: null, dueAt: { lt: now } },
          include: { item: unit, borrower: person, reservation: { select: { booking } } },
          orderBy: { dueAt: 'asc' },
        }),
        reader.item.findMany({
          where: { state: 'MAINTENANCE' },
          include: { model: true },
          orderBy: { assetTag: 'asc' },
        }),
        reader.loan.count({ where: { returnedAt: null } }),
      ]);
      const view = (i: (typeof pickups)[number]['item']): AgendaUnit => ({
        assetTag: i.assetTag,
        name: i.model.name,
        photoUrl: i.model.photoUrl,
        category: i.model.category.slug,
      });
      const groups = new Map<string, AgendaRow>();
      const add = (
        kind: AgendaRow['kind'],
        at: Date,
        who: AgendaRow['who'],
        code: string | null,
        fallback: string,
        u: AgendaUnit,
      ) => {
        const key = `${kind}:${code ?? fallback}`;
        const row = groups.get(key) ?? { key, kind, at, who, code, units: [] };
        row.units.push(u);
        if (+at < +row.at) row.at = at;
        groups.set(key, row);
      };
      for (const l of overdue)
        add('Late', l.dueAt, l.borrower, l.reservation.booking?.code ?? null, l.id, view(l.item));
      for (const r of pickups)
        add('Pickup', r.startsAt, r.user, r.booking?.code ?? null, r.id, view(r.item));
      for (const l of returns)
        add('Return', l.dueAt, l.borrower, l.reservation.booking?.code ?? null, l.id, view(l.item));
      const agenda = [...groups.values()].sort(
        (a, b) => Number(b.kind === 'Late') - Number(a.kind === 'Late') || +a.at - +b.at,
      );
      const lateHours = overdue.length ? Math.round((+now - +overdue[0].dueAt) / 3600000) : 0;
      return {
        pickups,
        returns,
        overdue,
        maintenance,
        agenda,
        now,
        stats: {
          outNow,
          pickupsToday: agenda.filter((r) => r.kind === 'Pickup').length,
          nextPickupAt: agenda.find((r) => r.kind === 'Pickup' && +r.at >= +now)?.at ?? null,
          late: overdue.length,
          lateNote: overdue.length
            ? `${overdue[0].item.model.name}, ${lateHours} ${lateHours === 1 ? 'hour' : 'hours'}`
            : 'Nothing late',
          inRepair: maintenance.length,
          repairNote: maintenance.length
            ? [...new Set(maintenance.map((m) => m.model.name))].slice(0, 2).join(', ')
            : 'Nothing in repair',
        },
      };
    },
    async detail(actor: Actor, input: unknown) {
      assertCan(actor, 'desk.read');
      const tag = tagSchema.parse(input);
      const item = await reader.item.findUnique({
        where: { assetTag: tag },
        include: {
          location: true,
          model: { include: { category: true } },
          loans: {
            where: { returnedAt: null },
            include: { borrower: { select: { id: true, name: true } } },
          },
          reservations: {
            where: { status: 'BOOKED', endsAt: { gt: nowFor(context) } },
            include: {
              user: { select: { id: true, name: true } },
              booking: { select: { code: true } },
            },
            orderBy: { startsAt: 'asc' },
          },
        },
      });
      if (!item) throw new DomainError('NOT_FOUND', `No item with tag ${tag}.`);
      return {
        ...item,
        name: item.model.name,
        photoUrl: item.model.photoUrl,
        category: item.model.category,
      };
    },
  };
}
export const desk = deskServices();
