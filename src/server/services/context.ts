import { randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { db } from '@/server/db/client';
import { mapDatabaseError } from '@/server/db/errors';
import { logMutation } from '@/server/log';
import type { UserActor } from '@/server/auth/policy';
export type Tx = Prisma.TransactionClient;
// Only seed/reset and integration tests supply an internal transaction/clock.
// No HTTP boundary accepts context; production calls use the exported default services.
export type ServiceContext = { tx?: Tx; now?: () => Date };
export const nowFor = (context: ServiceContext) => context.now?.() ?? new Date();
export async function transaction<T>(context: ServiceContext, work: (tx: Tx) => Promise<T>) {
  const coordinated = async (tx: Tx) => {
    // Daily reset takes the exclusive form before touching tables. Ordinary transactions
    // share this lock, so they remain concurrent with each other and finish before reset.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(7320301)::text`;
    return work(tx);
  };
  try {
    return await (context.tx ? coordinated(context.tx) : db.$transaction(coordinated));
  } catch (error) {
    throw mapDatabaseError(error);
  }
}
export async function mutation<T>(
  context: ServiceContext,
  actor: UserActor,
  action: string,
  itemId: string | undefined,
  work: (tx: Tx) => Promise<T>,
) {
  const started = performance.now();
  let outcome: 'success' | 'failure' = 'failure';
  try {
    const result = await transaction(context, work);
    outcome = 'success';
    return result;
  } finally {
    if (!context.tx)
      logMutation({
        requestId: actor.requestId ?? randomUUID(),
        actorId: actor.id,
        action,
        itemId,
        durationMs: Math.round(performance.now() - started),
        outcome,
      });
  }
}
export async function lockItem(tx: Tx, itemId: string) {
  await tx.$queryRaw`SELECT id FROM "Item" WHERE id=${itemId}::uuid FOR UPDATE`;
}
export async function lockBorrower(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR UPDATE`;
}
export async function event(
  tx: Tx,
  input: Prisma.CustodyEventUncheckedCreateInput,
  occurredAt: Date,
) {
  return tx.custodyEvent.create({ data: { ...input, occurredAt } });
}
