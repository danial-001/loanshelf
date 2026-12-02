import { DomainError } from '@/domain/errors';
export type UserActor = { id: string; role: 'BORROWER' | 'MANAGER'; requestId?: string };
export const SYSTEM_ACTOR = Object.freeze({ id: 'system', role: 'SYSTEM' as const });
export type Actor = UserActor | typeof SYSTEM_ACTOR | null;
type Resource = { userId: string };
const signedIn = (actor: Actor) => actor !== null && actor.role !== 'SYSTEM';
const manager = (actor: Actor) => signedIn(actor) && actor?.role === 'MANAGER';
const policies = {
  'items.read': () => true,
  'catalogue.read': () => true,
  'bookings.create': (a: Actor) => signedIn(a) && a?.role === 'BORROWER',
  'bookings.read': signedIn,
  'items.manage': manager,
  'reservations.create': (a: Actor) => signedIn(a) && a?.role === 'BORROWER',
  'reservations.cancel': (a: Actor, r?: Resource) =>
    signedIn(a) && (a?.role === 'MANAGER' || a?.id === r?.userId),
  'reservations.read': signedIn,
  'loans.manage': manager,
  'loans.mine': signedIn,
  'desk.read': manager,
  'custody.read': signedIn,
  'users.list': manager,
  'users.manage': manager,
  auth: () => true,
  seed: (a: Actor) => a === SYSTEM_ACTOR,
} satisfies Record<string, (actor: Actor, resource?: Resource) => boolean>;
export type Action = keyof typeof policies;
type PublicAction = 'items.read' | 'catalogue.read' | 'auth' | 'seed';
export function assertCan(actor: Actor, action: PublicAction, resource?: Resource): void;
export function assertCan(
  actor: Actor,
  action: Exclude<Action, PublicAction>,
  resource?: Resource,
): asserts actor is UserActor;
export function assertCan(actor: Actor, action: Action, resource?: Resource): void {
  const rule: (a: Actor, r?: Resource) => boolean = policies[action];
  if (!rule(actor, resource))
    throw new DomainError(actor === null ? 'UNAUTHENTICATED' : 'FORBIDDEN');
}
