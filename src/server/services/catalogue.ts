import { z } from 'zod';
import { db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import {
  conditionRank,
  dayAvailability,
  unitFree,
  type DayAvailability,
  type Interval,
} from '@/domain/booking';
import { DomainError } from '@/domain/errors';
import { env } from '@/lib/env';
import { defaultWeekend, labDays } from '@/lib/time';
import { nowFor, type ServiceContext } from './context';

const LIVE = ['BOOKED', 'CHECKED_OUT'] as const;
const filtersSchema = z
  .object({
    search: z.string().trim().max(120).default(''),
    category: z.string().max(80).default(''),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    onlyFree: z.boolean().default(false),
  })
  .refine(
    (v) => (!v.startsAt && !v.endsAt) || (v.startsAt && v.endsAt && +v.endsAt > +v.startsAt),
    { message: 'Choose a valid pickup and return range.', path: ['endsAt'] },
  );
const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/);

type UnitState = {
  id: string;
  assetTag: string;
  state: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';
  currentCondition: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'DAMAGED';
  openLoan: boolean;
  overdue: boolean;
  bookings: Interval[];
};

function unitIsFree(u: UnitState, window: Interval) {
  return u.state === 'ACTIVE' && !u.overdue && unitFree(u.bookings, window);
}

/** Load the units of the given models with the bookings that matter from `from` onwards. */
async function loadUnits(
  reader: typeof db | Prisma.TransactionClient,
  where: Prisma.ItemWhereInput,
  from: Date,
  now: Date,
) {
  const rows = await reader.item.findMany({
    where: { ...where, state: { not: 'RETIRED' } },
    select: {
      id: true,
      assetTag: true,
      modelId: true,
      state: true,
      currentCondition: true,
      loans: { where: { returnedAt: null }, select: { dueAt: true } },
      reservations: {
        where: { status: { in: [...LIVE] }, endsAt: { gt: from } },
        select: { startsAt: true, endsAt: true },
        orderBy: { startsAt: 'asc' },
      },
    },
    orderBy: { assetTag: 'asc' },
  });
  return rows.map((r) => ({
    modelId: r.modelId,
    unit: {
      id: r.id,
      assetTag: r.assetTag,
      state: r.state,
      currentCondition: r.currentCondition,
      openLoan: r.loans.length > 0,
      overdue: r.loans.some((l) => +l.dueAt < +now),
      bookings: r.reservations,
    } satisfies UnitState,
  }));
}

/** Earliest time any unit of a model becomes free for a window of the same length. */
function nextFreeAt(units: UnitState[], window: Interval) {
  const duration = +window.endsAt - +window.startsAt;
  let best: Date | null = null;
  for (const u of units.filter((x) => x.state === 'ACTIVE')) {
    let start = +window.startsAt;
    for (const b of u.bookings)
      if (+b.startsAt < start + duration && +b.endsAt > start) start = +b.endsAt;
    if (!best || start < +best) best = new Date(start);
  }
  return best;
}

export function catalogueServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;
  return {
    /** Page title lookup; null when the slug is unknown. */
    async modelName(slug: string) {
      const parsed = slugSchema.safeParse(slug);
      if (!parsed.success) return null;
      return (
        (await reader.model.findUnique({ where: { slug: parsed.data }, select: { name: true } }))
          ?.name ?? null
      );
    },

    /** Default booking window shown on the browse page: the coming weekend. */
    defaultWindow() {
      return defaultWeekend(nowFor(context), env.LAB_TIMEZONE);
    },

    /** One card per model with how many units are free for the window and a 3-day strip. */
    async listModels(actor: Actor, input: unknown = {}) {
      assertCan(actor, 'catalogue.read');
      const f = filtersSchema.parse(input);
      const now = nowFor(context);
      const window =
        f.startsAt && f.endsAt ? { startsAt: f.startsAt, endsAt: f.endsAt } : this.defaultWindow();
      const where: Prisma.ModelWhereInput = {};
      if (f.category) where.category = { slug: f.category };
      if (f.search)
        where.OR = [
          ...(['name', 'brand', 'modelName'] as const).map((k) => ({
            [k]: { contains: f.search, mode: 'insensitive' as const },
          })),
          { units: { some: { assetTag: { contains: f.search, mode: 'insensitive' as const } } } },
        ];
      const models = (
        await reader.model.findMany({
          where,
          include: { category: true },
          orderBy: { name: 'asc' },
        })
      ).sort((a, b) => categoryRank(a.category.slug) - categoryRank(b.category.slug));
      const units = await loadUnits(
        reader,
        { modelId: { in: models.map((m) => m.id) } },
        window.startsAt,
        now,
      );
      const days = labDays(window.startsAt, 3, env.LAB_TIMEZONE);
      const cards = models
        .map((m) => {
          const mine = units.filter((u) => u.modelId === m.id).map((u) => u.unit);
          const live = mine.filter((u) => u.state !== 'RETIRED');
          const free = live.filter((u) => unitIsFree(u, window)).length;
          const repair = live.filter((u) => u.state === 'MAINTENANCE').length;
          const strip: { label: string; status: DayAvailability }[] = days.map((d) => ({
            label: d.label,
            status: dayAvailability(
              live.map((u) => ({ state: u.state, openLoan: u.overdue, bookings: u.bookings })),
              d,
            ),
          }));
          return {
            id: m.id,
            slug: m.slug,
            name: m.name,
            brand: m.brand,
            modelName: m.modelName,
            spec: specLine(m.specs),
            photoUrl: m.photoUrl,
            category: { name: m.category.name, slug: m.category.slug },
            units: live.length,
            freeUnits: free,
            inRepair: repair,
            nextFreeAt: free === 0 && repair < live.length ? nextFreeAt(live, window) : null,
            days: strip,
          };
        })
        .filter((c) => c.units > 0 && (!f.onlyFree || c.freeUnits > 0));
      return {
        window,
        cards,
        totals: { models: models.length, units: units.length },
      };
    },

    /** The item page: model, every unit with its 14-day bookings, and suggestions. */
    async getModel(actor: Actor, input: unknown) {
      assertCan(actor, 'catalogue.read');
      const { slug, startsAt, endsAt } = z
        .object({
          slug: slugSchema,
          startsAt: z.coerce.date().optional(),
          endsAt: z.coerce.date().optional(),
        })
        .parse(input);
      const model = await reader.model.findUnique({ where: { slug }, include: { category: true } });
      if (!model) throw new DomainError('NOT_FOUND', 'That item is not in the catalogue.');
      const now = nowFor(context);
      const window =
        startsAt && endsAt && +endsAt > +startsAt ? { startsAt, endsAt } : this.defaultWindow();
      const from = labDays(now, 1, env.LAB_TIMEZONE)[0].startsAt;
      const units = (await loadUnits(reader, { modelId: model.id }, from, now)).map((u) => u.unit);
      const assigned = units
        .filter((u) => unitIsFree(u, window))
        // Same order as bookings.createKit: best condition first, then asset tag.
        .sort(
          (a, b) =>
            conditionRank[a.currentCondition] - conditionRank[b.currentCondition] ||
            a.assetTag.localeCompare(b.assetTag),
        )[0];
      return {
        ...model,
        specs: Array.isArray(model.specs)
          ? (model.specs as { label: string; value: string }[])
          : [],
        window,
        ribbonDays: labDays(from, 14, env.LAB_TIMEZONE),
        units,
        freeUnits: units.filter((u) => unitIsFree(u, window)).length,
        assignedTag: assigned?.assetTag ?? null,
        assignedCondition: assigned?.currentCondition ?? null,
        withs: await this.oftenBookedWith(actor, { modelId: model.id, window }),
      };
    },

    /** Models most often booked in the same kit, topped up with other categories. */
    async oftenBookedWith(actor: Actor, input: { modelId: string; window: Interval }) {
      assertCan(actor, 'catalogue.read');
      const now = nowFor(context);
      const pairs = await reader.$queryRaw<{ modelId: string; n: bigint }[]>`
        SELECT i2."modelId" AS "modelId", COUNT(*) AS n
        FROM "Reservation" r1
        JOIN "Item" i1 ON i1.id = r1."itemId"
        JOIN "Reservation" r2 ON r2."bookingId" = r1."bookingId" AND r2.id <> r1.id
        JOIN "Item" i2 ON i2.id = r2."itemId"
        WHERE i1."modelId" = ${input.modelId}::uuid AND r1."bookingId" IS NOT NULL
          AND i2."modelId" <> ${input.modelId}::uuid
        GROUP BY i2."modelId" ORDER BY n DESC LIMIT 4`;
      const self = await reader.model.findUniqueOrThrow({ where: { id: input.modelId } });
      const ids = pairs.map((p) => p.modelId);
      if (ids.length < 4) {
        const fill = await reader.model.findMany({
          where: { id: { notIn: [input.modelId, ...ids] }, categoryId: { not: self.categoryId } },
          orderBy: { name: 'asc' },
          take: 12,
          select: { id: true, categoryId: true },
        });
        const seen = new Set<string>();
        for (const m of fill)
          if (ids.length < 4 && !seen.has(m.categoryId)) {
            seen.add(m.categoryId);
            ids.push(m.id);
          }
      }
      const models = await reader.model.findMany({
        where: { id: { in: ids } },
        include: { category: true },
      });
      const units = await loadUnits(reader, { modelId: { in: ids } }, input.window.startsAt, now);
      return ids
        .map((id) => models.find((m) => m.id === id)!)
        .filter(Boolean)
        .map((m) => {
          const mine = units.filter((u) => u.modelId === m.id).map((u) => u.unit);
          const free = mine.filter((u) => unitIsFree(u, input.window)).length;
          return {
            id: m.id,
            slug: m.slug,
            name: m.name,
            photoUrl: m.photoUrl,
            category: m.category.slug,
            freeUnits: free,
            units: mine.length,
            inRepair: mine.length > 0 && mine.every((u) => u.state === 'MAINTENANCE'),
            nextFreeAt: free ? null : nextFreeAt(mine, input.window),
          };
        });
    },
  };
}

/** The first spec is the card's one-line summary ("Full-frame DSLR", "Macro lens · EF"). */
function specLine(specs: Prisma.JsonValue) {
  if (!Array.isArray(specs)) return '';
  const first = specs[0] as { value?: string } | undefined;
  return first?.value ?? '';
}

/** Gear-room order: what people usually start a kit with comes first. */
const CATEGORY_ORDER = ['cameras', 'lenses', 'audio', 'lighting', 'grip', 'microscopy'];
export function categoryRank(slug: string) {
  const i = CATEGORY_ORDER.indexOf(slug);
  return i === -1 ? CATEGORY_ORDER.length : i;
}

export const catalogue = catalogueServices();
