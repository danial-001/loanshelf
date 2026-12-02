'use server';
import { z } from 'zod';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser, requireManager } from '@/server/auth/current-user';
import { AUTH_COOKIE, cookieOptions } from '@/server/auth/cookies';
import { signToken } from '@/server/auth/jwt';
import { users } from '@/server/services/users';
import { items } from '@/server/services/items';
import { loans } from '@/server/services/loans';
import { bookings } from '@/server/services/bookings';
import { DomainError } from '@/domain/errors';
import { env } from '@/lib/env';
import { formatLab, formatShort, labLocalToUtc, localInput } from '@/lib/time';
import type { FormState, KitFormState } from '@/lib/form-state';
import { KIT_COOKIE, cookieBase, parseKit } from '@/lib/kit';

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
      message: `${error.message}${next ? ` Next free window: ${formatLab(next.startsAt, env.LAB_TIMEZONE)} – ${formatLab(next.endsAt, env.LAB_TIMEZONE)}.` : ''}`,
    };
  }
  return { ...base, message: 'We couldn’t save that change. Please try again.' };
}
function localDate(form: FormData, key: string) {
  try {
    return labLocalToUtc(text(form, key), env.LAB_TIMEZONE);
  } catch {
    throw new DomainError('INVALID_INPUT', 'Choose a valid pickup and return time.');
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
/** Sign the person in: a signed JWT in an HttpOnly cookie (see src/server/auth/jwt.ts). */
async function startSession(user: { id: string; role: 'BORROWER' | 'MANAGER' }) {
  (await cookies()).set(
    AUTH_COOKIE,
    await signToken({ sub: user.id, role: user.role }),
    cookieOptions,
  );
}

// ---------------- accounts ----------------
export async function loginAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const user = await users.login(null, {
      email: text(form, 'email'),
      password: text(form, 'password'),
    });
    await startSession(user);
    revalidatePath('/', 'layout');
    const next = safeNext(text(form, 'next'));
    return {
      ok: true,
      redirectTo: next === '/' && user.role === 'MANAGER' ? '/desk' : next,
      message: `Welcome back, ${user.name.split(' ')[0]}.`,
    };
  } catch (error) {
    return failed(error, form);
  }
}
export async function signupAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const user = await users.signup(null, {
      name: text(form, 'name'),
      email: text(form, 'email'),
      password: text(form, 'password'),
    });
    await startSession(user);
    revalidatePath('/', 'layout');
    return user.role === 'MANAGER'
      ? {
          ok: true,
          redirectTo: '/desk',
          message: 'Account created. As the first person here, you manage the lab.',
        }
      : { ok: true, redirectTo: '/', message: 'Account created. Pick your dates and book gear.' };
  } catch (error) {
    return failed(error, form);
  }
}
export async function logoutAction() {
  (await cookies()).delete(AUTH_COOKIE);
  revalidatePath('/', 'layout');
  redirect('/login');
}
export async function setRoleAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  return save(
    form,
    () =>
      users.setRole(actor, {
        userId: text(form, 'userId'),
        role: text(form, 'role'),
      }),
    text(form, 'role') === 'MANAGER' ? 'Promoted to lab manager.' : 'Changed to borrower.',
  );
}

// ---------------- items (managers) ----------------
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
    'Handed over. Condition recorded.',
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
    'Item status updated.',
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

// ---------------- kit and bookings ----------------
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
    return {
      ok: false,
      revision: Date.now(),
      message: 'Bookings are made from a borrower account.',
    };
  const jar = await cookies();
  // "Book" on an item page books just that model; the cart books everything in it.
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
    refresh();
    return {
      ok: true,
      message: `Booked. Your pickup code is ${kit.code}.`,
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
    'Booking cancelled. The items are available again.',
  );
}

// ---------------- desk ----------------
/** Keep the desk on the booking being worked on (its code travels in the form). */
function deskBack(form: FormData) {
  const code = text(form, 'code');
  return /^BK-[A-Z0-9]{5}$/.test(code) ? `/desk?code=${code}` : undefined;
}
/** Hand over one unit of a booking with its condition grade. */
export async function handoverAction(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireManager();
  try {
    await loans.checkOut(actor, {
      reservationId: text(form, 'reservationId'),
      dueAt: new Date(text(form, 'dueAt')),
      condition: { grade: text(form, 'grade'), notes: text(form, 'notes') },
    });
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
