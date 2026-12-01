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
import { formatLab, labLocalToUtc } from '@/lib/time';
import type { FormState } from '@/lib/form-state';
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
  revalidatePath('/');
  revalidatePath('/me');
  revalidatePath('/desk');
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
