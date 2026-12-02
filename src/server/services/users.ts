import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { hashPassword, passwordSchema, verifyPassword } from '@/server/auth/password';
import { DomainError } from '@/domain/errors';
import { idSchema } from '@/lib/schemas';
import { transaction, type ServiceContext } from './context';
import { logMutation } from '@/server/log';

const userSelect = { id: true, name: true, email: true, role: true } as const;
const emailSchema = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const credentials = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
const emailHashOf = (email: string) => createHash('sha256').update(email).digest('hex');
// One lock for "who is the lab's first manager", so two simultaneous sign-ups can't both win.
const FIRST_MANAGER_LOCK = 7320302;

export function userServices(context: ServiceContext = {}) {
  const reader = context.tx ?? db;
  const now = () => context.now?.() ?? new Date();
  const audit = (
    action: string,
    started: number,
    actorId?: string,
    outcome: 'success' | 'failure' = 'success',
  ) => {
    if (!context.tx)
      logMutation({
        requestId: randomUUID(),
        action,
        actorId,
        durationMs: Math.round(performance.now() - started),
        outcome,
      });
  };
  return {
    /**
     * Create an account. The first real (non-system) account becomes the lab manager;
     * everyone after that is a borrower until a manager promotes them.
     */
    async signup(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      const started = performance.now();
      const data = z
        .object({
          email: emailSchema,
          name: z.string().trim().min(1).max(100),
          password: passwordSchema,
        })
        .parse(input);
      const passwordHash = await hashPassword(data.password);
      const user = await transaction(context, async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${FIRST_MANAGER_LOCK})::text`;
        if (await tx.user.findUnique({ where: { email: data.email } })) return null;
        const managers = await tx.user.count({ where: { role: 'MANAGER', isSystem: false } });
        return tx.user.create({
          data: {
            email: data.email,
            name: data.name,
            passwordHash,
            role: managers === 0 ? 'MANAGER' : 'BORROWER',
            createdAt: now(),
          },
          select: userSelect,
        });
      });
      if (!user)
        throw new DomainError(
          'INVALID_CREDENTIALS',
          'An account with this email already exists. Try signing in.',
        );
      audit('auth.signup', started, user.id);
      return user;
    },

    /** Check email + password with a throttle: 5 failures in 15 minutes locks the email for 15 minutes. */
    async login(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      const started = performance.now();
      const data = credentials.parse(input);
      const emailHash = emailHashOf(data.email);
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
        // Same work for unknown emails, so timing doesn't reveal which accounts exist.
        const valid =
          user && !user.isSystem
            ? await verifyPassword(user.passwordHash, data.password)
            : await verifyPassword(await dummyHash, data.password);
        if (!user || user.isSystem || !valid) {
          await tx.loginAttempt.create({ data: { emailHash, createdAt: now() } });
          return { failure: 'INVALID_CREDENTIALS' as const };
        }
        await tx.loginAttempt.deleteMany({ where: { emailHash } });
        return { user: { id: user.id, name: user.name, email: user.email, role: user.role } };
      });
      if (!('user' in result) || !result.user) {
        audit('auth.login', started, undefined, 'failure');
        throw new DomainError(
          'failure' in result && result.failure ? result.failure : 'INVALID_CREDENTIALS',
        );
      }
      audit('auth.login', started, result.user.id);
      return result.user;
    },

    /** Load the person behind a verified token. Deleted or system accounts read as signed out. */
    async byId(actor: Actor, input: unknown) {
      assertCan(actor, 'auth');
      const id = idSchema.safeParse(input);
      if (!id.success) return null;
      const user = await reader.user.findUnique({
        where: { id: id.data },
        select: { ...userSelect, isSystem: true },
      });
      if (!user || user.isSystem) return null;
      return { id: user.id, name: user.name, email: user.email, role: user.role };
    },

    /** Whether the lab already has a (real) manager; the sign-up page explains the first-account rule. */
    async hasManager(actor: Actor) {
      assertCan(actor, 'auth');
      return (await reader.user.count({ where: { role: 'MANAGER', isSystem: false } })) > 0;
    },

    async borrowers(actor: Actor) {
      assertCan(actor, 'users.list');
      return reader.user.findMany({
        where: { role: 'BORROWER', isSystem: false },
        select: userSelect,
        orderBy: { name: 'asc' },
      });
    },

    /** Everyone in the lab, for the manager's People page. */
    async people(actor: Actor) {
      assertCan(actor, 'users.list');
      return reader.user.findMany({
        where: { isSystem: false },
        select: { ...userSelect, createdAt: true },
        orderBy: [{ role: 'desc' }, { name: 'asc' }],
      });
    },

    /** Managers promote or demote others. The last manager cannot step down. */
    async setRole(actor: Actor, input: unknown) {
      assertCan(actor, 'users.manage');
      const data = z
        .object({ userId: idSchema, role: z.enum(['BORROWER', 'MANAGER']) })
        .parse(input);
      const started = performance.now();
      const user = await transaction(context, async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${FIRST_MANAGER_LOCK})::text`;
        const target = await tx.user.findUnique({ where: { id: data.userId } });
        if (!target || target.isSystem) throw new DomainError('NOT_FOUND');
        if (data.role === 'BORROWER' && target.role === 'MANAGER') {
          const managers = await tx.user.count({ where: { role: 'MANAGER', isSystem: false } });
          if (managers <= 1)
            throw new DomainError('INVALID_STATE', 'The lab needs at least one manager.');
        }
        return tx.user.update({
          where: { id: data.userId },
          data: { role: data.role },
          select: userSelect,
        });
      });
      audit('users.set_role', started, actor.id);
      return user;
    },
  };
}
const dummyHash = hashPassword('not-a-real-password-for-timing');
export const users = userServices();
