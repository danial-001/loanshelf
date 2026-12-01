import { z } from 'zod';
import { db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { catalogueStatus } from '@/domain/booking';
import { DomainError } from '@/domain/errors';
import { idSchema, itemFiltersSchema, itemSchema, tagSchema } from '@/lib/schemas';
import { uploadPhoto, photoFileSchema } from './photos';
import { availabilityDays } from '@/lib/time';
import { env } from '@/lib/env';
import { event, lockItem, mutation, nowFor, type ServiceContext } from './context';
export function itemServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;
  return {
    async list(actor: Actor, input: unknown = {}) {
      assertCan(actor, 'items.read');
      const filters = itemFiltersSchema.parse(input);
      const now = nowFor(context);
      const where: Prisma.ItemWhereInput = { state: { not: 'RETIRED' } };
      if (filters.search)
        where.OR = ['name', 'brand', 'model', 'assetTag'].map((key) => ({
          [key]: { contains: filters.search, mode: 'insensitive' },
        }));
      if (filters.category) where.category = { slug: filters.category };
      if (filters.startsAt && filters.endsAt) {
        where.state = 'ACTIVE';
        where.loans = { none: { returnedAt: null } };
        where.reservations = {
          none: {
            status: { in: ['BOOKED', 'CHECKED_OUT'] },
            startsAt: { lt: filters.endsAt },
            endsAt: { gt: filters.startsAt },
          },
        };
      }
      const rows = await reader.item.findMany({
        where,
        include: {
          category: true,
          location: true,
          loans: { where: { returnedAt: null }, select: { id: true } },
          reservations: {
            where: { status: { in: ['BOOKED', 'CHECKED_OUT'] }, endsAt: { gt: now } },
            select: { startsAt: true, endsAt: true },
          },
        },
        orderBy: { assetTag: 'asc' },
      });
      return rows.map(({ loans, reservations, ...item }) => ({
        ...item,
        status: catalogueStatus(item.state, loans.length > 0, reservations, now),
      }));
    },
    async getByTag(actor: Actor, input: unknown) {
      assertCan(actor, 'items.read');
      const tag = tagSchema.parse(input);
      const item = await reader.item.findUnique({
        where: { assetTag: tag },
        include: { category: true, location: true },
      });
      if (!item) throw new DomainError('NOT_FOUND', `No item with tag ${tag}.`);
      const bookings = await reader.reservation.findMany({
        where: {
          itemId: item.id,
          status: { in: ['BOOKED', 'CHECKED_OUT'] },
          endsAt: { gt: nowFor(context) },
        },
        select: { startsAt: true, endsAt: true },
        orderBy: { startsAt: 'asc' },
      });
      const open = await reader.loan.findFirst({
        where: { itemId: item.id, returnedAt: null },
        select: { dueAt: true },
      });
      const suggestedStart = new Date(Math.ceil((+nowFor(context) + 3600000) / 60000) * 60000);
      return {
        ...item,
        bookings,
        openLoan: open,
        status: catalogueStatus(item.state, !!open, bookings, nowFor(context)),
        availability: availabilityDays(bookings, nowFor(context), env.LAB_TIMEZONE),
        formWindow: { startsAt: suggestedStart, endsAt: new Date(+suggestedStart + 4 * 3600000) },
      };
    },
    async options(actor: Actor) {
      assertCan(actor, 'items.read');
      const [categories, locations] = await Promise.all([
        reader.category.findMany({ orderBy: { name: 'asc' } }),
        reader.location.findMany({ orderBy: { name: 'asc' } }),
      ]);
      return { categories, locations };
    },
    async create(actor: Actor, input: unknown) {
      assertCan(actor, 'items.manage');
      const raw = z.record(z.string(), z.unknown()).parse(input);
      const file = photoFileSchema.optional().parse(raw.photoFile);
      const data = itemSchema.parse({
        ...raw,
        photoUrl: file ? '/uploads/pending.webp' : raw.photoUrl,
      });
      if (file) {
        data.photoUrl = await uploadPhoto(actor, file);
        data.photoCredit = 'Uploaded by the lab manager.';
      }
      return mutation(context, actor, 'items.create', undefined, async (tx) => {
        const item = await tx.item.create({
          data: { ...data, createdAt: nowFor(context), updatedAt: nowFor(context) },
        });
        await event(
          tx,
          {
            itemId: item.id,
            type: 'ITEM_CREATED',
            actorId: actor.id,
            data: { grade: item.currentCondition },
          },
          nowFor(context),
        );
        return item;
      });
    },
    async update(actor: Actor, input: unknown) {
      assertCan(actor, 'items.manage');
      const raw = z.record(z.string(), z.unknown()).parse(input);
      const file = photoFileSchema.optional().parse(raw.photoFile);
      const { id, ...data } = itemSchema
        .omit({ assetTag: true, currentCondition: true })
        .extend({ id: idSchema })
        .parse({ ...raw, photoUrl: file ? '/uploads/pending.webp' : raw.photoUrl });
      if (file) {
        data.photoUrl = await uploadPhoto(actor, file);
        data.photoCredit = 'Uploaded by the lab manager.';
      }
      return mutation(context, actor, 'items.update', id, async (tx) => {
        await lockItem(tx, id);
        const item = await tx.item.update({ where: { id }, data });
        await event(
          tx,
          { itemId: id, actorId: actor.id, type: 'ITEM_UPDATED', data: {} },
          nowFor(context),
        );
        return item;
      });
    },
    async setMaintenance(actor: Actor, input: unknown) {
      assertCan(actor, 'items.manage');
      const { itemId, maintenance } = z
        .object({ itemId: idSchema, maintenance: z.boolean() })
        .parse(input);
      return mutation(context, actor, 'items.maintenance', itemId, async (tx) => {
        await lockItem(tx, itemId);
        const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
        if (
          item.state === 'RETIRED' ||
          (maintenance && item.state === 'MAINTENANCE') ||
          (!maintenance && item.state !== 'MAINTENANCE')
        )
          throw new DomainError('INVALID_STATE');
        if (await tx.loan.findFirst({ where: { itemId, returnedAt: null } }))
          throw new DomainError('OPEN_LOAN');
        const result = await tx.item.update({
          where: { id: itemId },
          data: { state: maintenance ? 'MAINTENANCE' : 'ACTIVE' },
        });
        await event(
          tx,
          {
            itemId,
            actorId: actor.id,
            type: maintenance ? 'MAINTENANCE_STARTED' : 'MAINTENANCE_ENDED',
            data: {},
          },
          nowFor(context),
        );
        return result;
      });
    },
    async retire(actor: Actor, input: unknown) {
      assertCan(actor, 'items.manage');
      const itemId = idSchema.parse(input);
      return mutation(context, actor, 'items.retire', itemId, async (tx) => {
        await lockItem(tx, itemId);
        if (await tx.loan.findFirst({ where: { itemId, returnedAt: null } }))
          throw new DomainError('OPEN_LOAN');
        if (
          await tx.reservation.count({
            where: { itemId, status: 'BOOKED', endsAt: { gt: nowFor(context) } },
          })
        )
          throw new DomainError(
            'INVALID_STATE',
            'Cancel upcoming reservations before retiring this item.',
          );
        const current = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
        if (current.state === 'RETIRED') throw new DomainError('INVALID_STATE');
        const item = await tx.item.update({ where: { id: itemId }, data: { state: 'RETIRED' } });
        await event(
          tx,
          { itemId, actorId: actor.id, type: 'ITEM_UPDATED', data: { state: 'RETIRED' } },
          nowFor(context),
        );
        return item;
      });
    },
  };
}
export const items = itemServices();
