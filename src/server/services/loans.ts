import { z } from 'zod';
import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { DomainError } from '@/domain/errors';
import { stateAfterReturn } from '@/domain/booking';
import { conditionSchema, idSchema } from '@/lib/schemas';
import { createBooking, settleBooking } from './reservations';
import { uploadPhoto, photoFileSchema } from './photos';
import { event, lockBorrower, lockItem, mutation, nowFor, type ServiceContext } from './context';
const checkoutSchema = z
  .object({
    reservationId: idSchema.optional(),
    walkUp: z.object({ itemId: idSchema, borrowerId: idSchema }).optional(),
    dueAt: z.coerce.date(),
    condition: conditionSchema,
  })
  .refine(
    (v) => Number(!!v.reservationId) + Number(!!v.walkUp) === 1,
    'Choose one reservation or walk-up.',
  );
export function loanServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;
  return {
    async checkOut(actor: Actor, input: unknown) {
      assertCan(actor, 'loans.manage');
      const data = checkoutSchema.parse(input);
      return mutation(context, actor, 'loans.checkout', data.walkUp?.itemId, async (tx) => {
        const original = data.reservationId
          ? await tx.reservation.findUniqueOrThrow({ where: { id: data.reservationId } })
          : null;
        const itemId = original?.itemId ?? data.walkUp!.itemId,
          userId = original?.userId ?? data.walkUp!.borrowerId;
        await lockBorrower(tx, userId);
        await lockItem(tx, itemId);
        const now = nowFor(context);
        const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
        if (item.state !== 'ACTIVE') throw new DomainError('ITEM_UNAVAILABLE');
        if (await tx.loan.findFirst({ where: { itemId, returnedAt: null } }))
          throw new DomainError('OPEN_LOAN');
        const borrower = await tx.user.findUniqueOrThrow({ where: { id: userId } });
        if (borrower.role !== 'BORROWER')
          throw new DomainError('INVALID_INPUT', 'Select a borrower.');
        let reservation = original
          ? await tx.reservation.findUniqueOrThrow({ where: { id: original.id } })
          : null;
        if (reservation) {
          if (reservation.status !== 'BOOKED' || +now >= +reservation.endsAt)
            throw new DomainError('INVALID_STATE', 'This booking can no longer be picked up.');
          if (+data.dueAt <= +now || +data.dueAt > +reservation.endsAt)
            throw new DomainError('INVALID_INPUT', 'Due time must fit inside the reservation.');
          if (+now < +reservation.startsAt)
            // Early pickup: pull the start forward. The exclusion constraint refuses this
            // (RESERVATION_CONFLICT) if someone else holds the unit in between.
            reservation = await tx.reservation.update({
              where: { id: reservation.id },
              data: { startsAt: now },
            });
        } else {
          reservation = await createBooking(tx, userId, itemId, now, data.dueAt, now);
          await event(
            tx,
            {
              itemId,
              actorId: actor.id,
              subjectUserId: userId,
              reservationId: reservation.id,
              type: 'RESERVED',
              data: { walkUp: true },
            },
            now,
          );
        }
        const loan = await tx.loan.create({
          data: {
            itemId,
            reservationId: reservation.id,
            borrowerId: userId,
            checkedOutById: actor.id,
            checkedOutAt: now,
            dueAt: data.dueAt,
          },
        });
        // Shrink a manager-chosen due time too; extension beyond the booking is forbidden.
        await tx.reservation.update({
          where: { id: reservation.id },
          data: { status: 'CHECKED_OUT', endsAt: data.dueAt },
        });
        await tx.conditionReport.create({
          data: {
            itemId,
            loanId: loan.id,
            kind: 'CHECKOUT',
            reportedById: actor.id,
            createdAt: now,
            ...data.condition,
          },
        });
        await tx.item.update({
          where: { id: itemId },
          data: { currentCondition: data.condition.grade },
        });
        await event(
          tx,
          {
            itemId,
            actorId: actor.id,
            subjectUserId: userId,
            loanId: loan.id,
            reservationId: reservation.id,
            type: 'CHECKED_OUT',
            data: { dueAt: data.dueAt.toISOString() },
          },
          now,
        );
        await event(
          tx,
          {
            itemId,
            actorId: actor.id,
            subjectUserId: userId,
            loanId: loan.id,
            type: 'CONDITION_RECORDED',
            data: { kind: 'CHECKOUT', grade: data.condition.grade, notes: data.condition.notes },
          },
          now,
        );
        return loan;
      });
    },
    async return(actor: Actor, input: unknown) {
      assertCan(actor, 'loans.manage');
      const { loanId, photoFile, ...condition } = conditionSchema
        .extend({ loanId: idSchema, photoFile: photoFileSchema.optional() })
        .parse(input);
      if (photoFile) condition.photoUrl = await uploadPhoto(actor, photoFile);
      return mutation(context, actor, 'loans.return', undefined, async (tx) => {
        const original = await tx.loan.findUniqueOrThrow({ where: { id: loanId } });
        await lockBorrower(tx, original.borrowerId);
        await lockItem(tx, original.itemId);
        const loan = await tx.loan.findUniqueOrThrow({
          where: { id: loanId },
          include: { reservation: true },
        });
        const now = nowFor(context);
        if (loan.returnedAt)
          throw new DomainError('INVALID_STATE', 'This loan has already been returned.');
        if (+now < +loan.checkedOutAt) throw new DomainError('INVALID_INPUT');
        const result = await tx.loan.update({
          where: { id: loanId },
          data: { returnedAt: now, returnedById: actor.id },
        });
        // At exact pickup time preserve a positive interval; COMPLETED already removes its blocking range.
        const endsAt = new Date(
          Math.max(+loan.reservation.startsAt + 1, Math.min(+loan.reservation.endsAt, +now)),
        );
        await tx.reservation.update({
          where: { id: loan.reservationId },
          data: { status: 'COMPLETED', endsAt },
        });
        await settleBooking(tx, loan.reservation.bookingId);
        await tx.conditionReport.create({
          data: {
            itemId: loan.itemId,
            loanId,
            kind: 'RETURN',
            ...condition,
            reportedById: actor.id,
            createdAt: now,
          },
        });
        await tx.item.update({
          where: { id: loan.itemId },
          data: { currentCondition: condition.grade, state: stateAfterReturn(condition.grade) },
        });
        const base = {
          itemId: loan.itemId,
          actorId: actor.id,
          subjectUserId: loan.borrowerId,
          loanId,
        };
        await event(
          tx,
          { ...base, reservationId: loan.reservationId, type: 'RETURNED', data: {} },
          now,
        );
        await event(
          tx,
          {
            ...base,
            type: 'CONDITION_RECORDED',
            data: {
              kind: 'RETURN',
              grade: condition.grade,
              notes: condition.notes,
              photoUrl: condition.photoUrl ?? null,
            },
          },
          now,
        );
        if (condition.grade === 'DAMAGED')
          await event(
            tx,
            { ...base, type: 'MAINTENANCE_STARTED', data: { reason: 'Damaged return' } },
            now,
          );
        return result;
      });
    },
    async listOverdue(actor: Actor) {
      assertCan(actor, 'desk.read');
      return reader.loan.findMany({
        where: { returnedAt: null, dueAt: { lt: nowFor(context) } },
        include: { item: true, borrower: { select: { id: true, name: true } } },
        orderBy: { dueAt: 'asc' },
      });
    },
  };
}
export const loans = loanServices();
