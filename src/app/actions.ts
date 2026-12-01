'use server';
import { z } from 'zod';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser, requireManager } from '@/server/auth/current-user';
import { SESSION_COOKIE, cookieOptions } from '@/server/auth/cookies';
import { users } from '@/server/services/users';
import { items } from '@/server/services/items';
import { reservations } from '@/server/services/reservations';
import { loans } from '@/server/services/loans';
import { DomainError } from '@/domain/errors';
import { env } from '@/lib/env';
import { formatLab, formatShort, labLocalToUtc, localInput } from '@/lib/time';
import type { FormState, KitFormState } from '@/lib/form-state';
import { bookings } from '@/server/services/bookings';
import {
  KIT_COOKIE,
  TOUR_COOKIE,
  cookieBase,
  parseKit,
  parseTour,
  type TourState,
} from '@/lib/kit';
const text = (form: FormData, key: string) =>
  z
    .string()
    .max(5000)
    .parse(form.get(key) ?? '');
function photo(form: FormData) {
  const file = form.get('photoFile');
  return file instanceof File && file.size > 0 ? file : undefined;
}
function values(form: FormData) {
  const allowed = [
    'name',
    'email',
    'startsAt',
    'endsAt',
    'dueAt',
    'grade',
    'notes',
    'assetTag',
    'brand',
    'model',
    'serialNumber',
    'description',
    'categoryId',
    'locationId',
    'photoCredit',
    'borrowerId',
    'reservationId',
  ];
  return Object.fromEntries(
    allowed.flatMap((key) => {
      const value = form.get(key);
      return typeof value === 'string' ? [[key, value.slice(0, 3000)]] : [];
    }),
  );
}
function failed(error: unknown, form: FormData): FormState {
  const base = { ok: false, values: values(form), revision: Date.now() };
  if (error instanceof z.ZodError) {
    const fields: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const name = issue.path.at(-1);
      if (typeof name === 'string') (fields[name] ??= []).push(issue.message);
    }
    return { ...base, message: 'Check the highlighted fields and try again.', errors: fields };
  }
  if (error instanceof DomainError) {
    const next = error.suggestedWindow;
    return {
      ...base,
      message: `${error.message}${next ? ` Next free window: ${formatLab(next.startsAt, env.LAB_TIMEZONE)} – ${formatLab(next.endsAt, env.LAB_TIMEZONE)} (${env.LAB_TIMEZONE}).` : ''}`,
    };
  }
  return { ...base, message: 'We couldn’t save that change. Please try again.' };
}
function localDate(form: FormData, key: string) {
  try {
    return labLocalToUtc(text(form, key), env.LAB_TIMEZONE);
  } catch {
    throw new DomainError(
      'INVALID_INPUT',
      `Choose a valid ${key === 'startsAt' ? 'pickup' : 'return'} time in ${env.LAB_TIMEZONE}.`,
    );
  }
}
function refresh(tag?: string) {
  revalidatePath('/', 'layout');
  if (tag) revalidatePath(`/items/${tag}`);
}
async function save(
  form: FormData,
  work: () => Promise<unknown>,
  message: string,
  tag?: string,
): Promise<FormState> {
  try {
    await work();
    refresh(tag);
    return { ok: true, message, revision: Date.now() };
  } catch (error) {
    return failed(error, form);
  }
}
function safeNext(value: string) {
  return /^\/(?!\/)[^\\]*$/.test(value) && !value.includes('\n') && !value.includes('\r')
    ? value
    : '/';
}
export async function loginAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const session = await users.login(null, {
      email: text(form, 'email'),
      password: text(form, 'password'),
    });
    (await cookies()).set(SESSION_COOKIE, session.token, {
      ...cookieOptions,
      expires: session.expiresAt,
    });
    revalidatePath('/', 'layout');
    return { ok: true, redirectTo: safeNext(text(form, 'next')), message: 'Signed in.' };
  } catch (error) {
    return failed(error, form);
  }
}
export async function signupAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const session = await users.signup(null, {
      name: text(form, 'name'),
      email: text(form, 'email'),
      password: text(form, 'password'),
    });
    (await cookies()).set(SESSION_COOKIE, session.token, {
      ...cookieOptions,
      expires: session.expiresAt,
    });
    revalidatePath('/', 'layout');
    return { ok: true, redirectTo: '/', message: 'Account created. Welcome to the lab.' };
  } catch (error) {
    return failed(error, form);
  }
}
export async function demoAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const session = await users.demo(null, text(form, 'role'));
    (await cookies()).set(SESSION_COOKIE, session.token, {
      ...cookieOptions,
      expires: session.expiresAt,
    });
    revalidatePath('/', 'layout');
    return {
      ok: true,
      redirectTo: session.user.role === 'MANAGER' ? '/desk' : '/',
      message: 'You’re exploring fictional demo data.',
    };
  } catch (error) {
    return failed(error, form);
  }
}
export async function logoutAction() {
  await users.logout(null, (await cookies()).get(SESSION_COOKIE)?.value);
  (await cookies()).delete(SESSION_COOKIE);
  revalidatePath('/', 'layout');
  redirect('/login');
}
export async function reserveAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireUser(`/items/${text(form, 'tag')}`);
  return save(
    form,
    () =>
      reservations.create(actor, {
        itemId: text(form, 'itemId'),
        startsAt: localDate(form, 'startsAt'),
        endsAt: localDate(form, 'endsAt'),
      }),
    'Reservation confirmed. You’ll find it in My loans.',
    text(form, 'tag'),
  );
}
export async function cancelAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireUser('/me');
  return save(
    form,
    () => reservations.cancel(actor, text(form, 'reservationId')),
    'Reservation cancelled.',
    text(form, 'tag'),
  );
}
export async function checkoutAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  return save(
    form,
    () =>
      loans.checkOut(actor, {
        ...(text(form, 'reservationId')
          ? { reservationId: text(form, 'reservationId') }
          : { walkUp: { itemId: text(form, 'itemId'), borrowerId: text(form, 'borrowerId') } }),
        dueAt: localDate(form, 'dueAt'),
        condition: { grade: text(form, 'grade'), notes: text(form, 'notes') },
      }),
    'Checked out. Condition recorded.',
    text(form, 'tag'),
  );
}
export async function returnAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  return save(
    form,
    () =>
      loans.return(actor, {
        loanId: text(form, 'loanId'),
        grade: text(form, 'grade'),
        notes: text(form, 'notes'),
        photoFile: photo(form),
      }),
    'Returned. Condition recorded.',
    text(form, 'tag'),
  );
}
export async function maintenanceAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  return save(
    form,
    () =>
      items.setMaintenance(actor, {
        itemId: text(form, 'itemId'),
        maintenance: z.enum(['true', 'false']).parse(text(form, 'maintenance')) === 'true',
      }),
    'Item state updated.',
    text(form, 'tag'),
  );
}
export async function retireAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  const result = await save(
    form,
    () => items.retire(actor, text(form, 'itemId')),
    'Item retired.',
    text(form, 'tag'),
  );
  return result.ok ? { ...result, redirectTo: '/' } : result;
}
export async function itemAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  try {
    const input = {
      ...Object.fromEntries(form),
      photoFile: photo(form),
      serialNumber: text(form, 'serialNumber') || null,
    };
    const item = text(form, 'id')
      ? await items.update(actor, input)
      : await items.create(actor, input);
    refresh(item.assetTag);
    return { ok: true, message: 'Item saved.', redirectTo: `/items/${item.assetTag}` };
  } catch (error) {
    return failed(error, form);
  }
}

// ---------------- kit, bookings and demo tour (v2) ----------------
async function setTour(next: Partial<TourState>) {
  const jar = await cookies();
  const current = parseTour(jar.get(TOUR_COOKIE)?.value);
  jar.set(TOUR_COOKIE, JSON.stringify({ ...current, ...next }), {
    ...cookieBase,
    maxAge: 86400 * 7,
  });
}
/** Move the demo tour forward (never backwards). No-op outside demo mode. */
async function advanceTour(step: TourState['step'], extra: Partial<TourState> = {}) {
  if (!env.DEMO_MODE) return;
  const current = parseTour((await cookies()).get(TOUR_COOKIE)?.value);
  if (current.step < step) await setTour({ ...extra, step });
}
export async function toggleKitAction(form: FormData) {
  const id = z.uuid().parse(form.get('modelId'));
  const jar = await cookies();
  const kit = parseKit(jar.get(KIT_COOKIE)?.value);
  const next = kit.includes(id) ? kit.filter((k) => k !== id) : [...kit, id].slice(0, 5);
  jar.set(KIT_COOKIE, next.join(','), { ...cookieBase, maxAge: 86400 * 7 });
  revalidatePath('/', 'layout');
}
export async function clearKitAction() {
  (await cookies()).delete(KIT_COOKIE);
  revalidatePath('/', 'layout');
}
export async function bookKitAction(
  _previous: KitFormState,
  form: FormData,
): Promise<KitFormState> {
  const back = new URLSearchParams({ from: text(form, 'from'), to: text(form, 'to') });
  const actor = await requireUser(`/?${back}`);
  if (actor.role !== 'BORROWER')
    return { ok: false, revision: Date.now(), message: 'Bookings are made by borrowers.' };
  const jar = await cookies();
  // "Book" on an item page books just that model; the tray books the whole kit.
  const single = text(form, 'modelId');
  const modelIds = single ? [z.uuid().parse(single)] : parseKit(jar.get(KIT_COOKIE)?.value);
  try {
    const kit = await bookings.createKit(actor, {
      modelIds,
      startsAt: localDate(form, 'from'),
      endsAt: localDate(form, 'to'),
    });
    if (single)
      jar.set(
        KIT_COOKIE,
        parseKit(jar.get(KIT_COOKIE)?.value)
          .filter((k) => k !== single)
          .join(','),
        { ...cookieBase, maxAge: 86400 * 7 },
      );
    else jar.delete(KIT_COOKIE);
    await advanceTour(2, { code: kit.code });
    refresh();
    return {
      ok: true,
      message: `Booked. Your pass is ${kit.code}.`,
      redirectTo: `/bookings/${kit.code}?new=1`,
    };
  } catch (error) {
    if (error instanceof DomainError && error.details) {
      const n = error.details.nextWindow;
      return {
        ok: false,
        revision: Date.now(),
        message: error.message,
        conflict: {
          modelName: error.details.modelName,
          alternatives: error.details.alternatives,
          nextWindow: n
            ? {
                from: localInput(n.startsAt, env.LAB_TIMEZONE),
                to: localInput(n.endsAt, env.LAB_TIMEZONE),
                label: `${formatShort(n.startsAt, env.LAB_TIMEZONE)} → ${formatShort(n.endsAt, env.LAB_TIMEZONE)}`,
              }
            : null,
        },
      };
    }
    return failed(error, form);
  }
}
export async function cancelBookingAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const actor = await requireUser('/me');
  return save(
    form,
    () => bookings.cancel(actor, text(form, 'code')),
    'Booking cancelled. The gear is back on the shelf.',
  );
}
export async function tourAction(form: FormData) {
  const intent = z.enum(['hide', 'show', 'restart']).parse(form.get('intent'));
  if (intent === 'restart') await setTour({ step: 1, off: false, code: undefined, tag: undefined });
  else await setTour({ off: intent === 'hide' });
  revalidatePath('/', 'layout');
}
/** Demo only: sign in as the other seeded person, used by the tour's switch link. */
export async function switchRoleAction(form: FormData) {
  if (!env.DEMO_MODE) redirect('/');
  const role = z.enum(['BORROWER', 'MANAGER']).parse(form.get('role'));
  const next = text(form, 'next');
  const session = await users.demo(null, role);
  (await cookies()).set(SESSION_COOKIE, session.token, {
    ...cookieOptions,
    expires: session.expiresAt,
  });
  revalidatePath('/', 'layout');
  redirect(safeNext(next || (role === 'MANAGER' ? '/desk' : '/')));
}
/** Hand over every remaining unit of a booking (one condition grade each). */
export async function handoverAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  const reservationId = text(form, 'reservationId');
  try {
    await loans.checkOut(actor, {
      reservationId,
      dueAt: new Date(text(form, 'dueAt')),
      condition: { grade: text(form, 'grade'), notes: text(form, 'notes') },
    });
    await advanceTour(3, { tag: text(form, 'tag') || undefined });
    refresh(text(form, 'tag'));
    return {
      ok: true,
      message: `${text(form, 'tag')} handed over.`,
      revision: Date.now(),
      redirectTo: deskBack(form),
    };
  } catch (error) {
    return failed(error, form);
  }
}
/** Keep the desk on the booking being worked on (its code travels in the form). */
function deskBack(form: FormData) {
  const code = text(form, 'code');
  return /^BK-[A-Z0-9]{5}$/.test(code) ? `/desk?code=${code}` : undefined;
}
/** Check a unit back in; a Damaged grade sends it for repair. */
export async function checkInAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  try {
    await loans.return(actor, {
      loanId: text(form, 'loanId'),
      grade: text(form, 'grade'),
      notes: text(form, 'notes'),
      photoFile: photo(form),
    });
    await advanceTour(4, { tag: text(form, 'tag') || undefined });
    refresh(text(form, 'tag'));
    return {
      ok: true,
      message:
        text(form, 'grade') === 'DAMAGED'
          ? `${text(form, 'tag')} checked in and sent for repair.`
          : `${text(form, 'tag')} checked in.`,
      revision: Date.now(),
      redirectTo: deskBack(form),
    };
  } catch (error) {
    return failed(error, form);
  }
}
