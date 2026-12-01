import { z } from 'zod';
import { createHash, randomBytes } from 'node:crypto';
import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { hashPassword, passwordSchema, verifyPassword } from '@/server/auth/password';
import { DomainError } from '@/domain/errors';
import { DAY } from '@/domain/booking';
import { env } from '@/lib/env';
import { transaction, type ServiceContext, type Tx } from './context';
const userSelect = { id: true, name: true, role: true, isDemo: true } as const;
const emailSchema = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const credentials = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
async function newSession(tx: Tx, userId: string, now: Date) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(+now + 30 * DAY);
  await tx.session.create({
    data: { userId, tokenHash: tokenHash(token), expiresAt, lastSeenAt: now },
  });
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: userSelect });
  return { token, expiresAt, user };
}
export function userServices(context: ServiceContext = {}) {
  const now = () => context.now?.() ?? new Date();
  return {
    async signup(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      const data = z
        .object({
          email: emailSchema,
          name: z.string().trim().min(1).max(100),
          password: passwordSchema,
        })
        .parse(input);
      const passwordHash = await hashPassword(data.password);
      const result = await transaction(context, async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${tokenHash(data.email)},0))::text`;
        if (await tx.user.findUnique({ where: { email: data.email } })) return null;
        const user = await tx.user.create({
          data: { email: data.email, name: data.name, passwordHash, role: 'BORROWER' },
        });
        return newSession(tx, user.id, now());
      });
      if (!result)
        throw new DomainError(
          'INVALID_CREDENTIALS',
          'Unable to create this account. Try signing in.',
        );
      return result;
    },
    async login(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      const data = credentials.parse(input);
      const emailHash = tokenHash(data.email);
      const result = await transaction(context, async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${emailHash},0))::text`;
        const attempts = await tx.loginAttempt.findMany({
          where: { emailHash },
          orderBy: { createdAt: 'desc' },
          take: 5,
        });
        if (
          attempts.length === 5 &&
          +attempts[0].createdAt - +attempts[4].createdAt <= 15 * 60_000 &&
          +now() - +attempts[0].createdAt < 15 * 60_000
        )
          return { failure: 'THROTTLED' as const };
        const user = await tx.user.findUnique({ where: { email: data.email } });
        const valid = user
          ? await verifyPassword(user.passwordHash, data.password)
          : await verifyPassword(await dummyHash, data.password);
        if (!user || !valid) {
          await tx.loginAttempt.create({ data: { emailHash, createdAt: now() } });
          return { failure: 'INVALID_CREDENTIALS' as const };
        }
        await tx.loginAttempt.deleteMany({ where: { emailHash } });
        return newSession(tx, user.id, now());
      });
      if ('failure' in result) throw new DomainError(result.failure);
      return result;
    },
    async demo(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      if (!env.DEMO_MODE) throw new DomainError('FORBIDDEN');
      const role = z.enum(['BORROWER', 'MANAGER']).parse(input);
      return transaction(context, async (tx) => {
        const email =
          role === 'BORROWER' ? 'ayesha.borrower@demo.loanshelf' : 'omar.manager@demo.loanshelf';
        const user = await tx.user.findFirst({
          where: { email, role, isDemo: true },
          select: userSelect,
        });
        if (!user) throw new DomainError('NOT_FOUND', 'Demo accounts have not been seeded.');
        return newSession(tx, user.id, now());
      });
    },
    async validateSession(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      const parsed = tokenSchema.safeParse(input);
      if (!parsed.success) return null;
      return transaction(context, async (tx) => {
        const session = await tx.session.findUnique({
          where: { tokenHash: tokenHash(parsed.data) },
          include: { user: { select: userSelect } },
        });
        if (!session || +session.expiresAt <= +now()) return null;
        const refreshed = +now() - +session.lastSeenAt >= DAY;
        const expiresAt = refreshed ? new Date(+now() + 30 * DAY) : session.expiresAt;
        if (refreshed)
          await tx.session.update({
            where: { id: session.id },
            data: { expiresAt, lastSeenAt: now() },
          });
        return { user: session.user, expiresAt, refreshed };
      });
    },
    async logout(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      const parsed = tokenSchema.safeParse(input);
      if (!parsed.success) return;
      await transaction(context, (tx) =>
        tx.session.deleteMany({ where: { tokenHash: tokenHash(parsed.data) } }),
      );
    },
    async borrowers(actor: Actor) {
      assertCan(actor, 'users.list');
      return db.user.findMany({
        where: { role: 'BORROWER' },
        select: userSelect,
        orderBy: { name: 'asc' },
      });
    },
  };
}
const dummyHash = hashPassword('not-a-real-password-for-timing');
export const users = userServices();
