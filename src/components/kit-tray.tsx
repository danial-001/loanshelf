'use client';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { bookKitAction, clearKitAction } from '@/app/actions';
import type { KitFormState } from '@/lib/form-state';
import { useNotify } from './notifications';
import { Icon } from './icons';

/**
 * Books the kit in the cookie (or one model when `modelId` is set) for the window.
 * A refused booking opens the conflict dialog with the ways forward.
 */
export function BookForm({
  from,
  to,
  rangeLabel,
  label,
  modelId,
  large,
}: {
  from: string;
  to: string;
  rangeLabel: string;
  label: string;
  modelId?: string;
  large?: boolean;
}) {
  const notify = useNotify();
  const router = useRouter();
  const [state, submit, pending] = useActionState(
    async (prev: KitFormState, data: FormData) => {
      const result = await bookKitAction(prev, data);
      if (result.ok && result.message) notify(result.message);
      else if (!result.ok && result.message && !result.conflict) notify(result.message);
      if (result.redirectTo) router.push(result.redirectTo);
      return result;
    },
    { ok: false } as KitFormState,
  );
  // Each refused booking has a new revision; closing the dialog dismisses that revision.
  const [dismissed, setDismissed] = useState<number | undefined>();
  const open = !!state.conflict && dismissed !== state.revision;
  const setOpen = (next: boolean) => {
    if (!next) setDismissed(state.revision);
  };
  const back = new URLSearchParams({ from, to }).toString();
  return (
    <>
      <form action={submit}>
        <input type="hidden" name="from" value={from} />
        <input type="hidden" name="to" value={to} />
        {modelId && <input type="hidden" name="modelId" value={modelId} />}
        <button
          className={`button primary ${large ? 'large' : ''}`}
          type="submit"
          disabled={pending}
        >
          {pending ? 'Booking…' : label}
        </button>
      </form>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog" role="alertdialog">
            <div
              className="row"
              style={{ alignItems: 'flex-start', ['--gap' as string]: '14px', flexWrap: 'nowrap' }}
            >
              <span
                className="option-icon"
                style={{
                  background: 'var(--busy-bg)',
                  color: 'var(--busy)',
                  width: 44,
                  height: 44,
                  flexBasis: 44,
                }}
              >
                <Icon name="clock" size={22} />
              </span>
              <div className="stack" style={{ ['--gap' as string]: '6px' }}>
                <Dialog.Title className="display-m">
                  {state.conflict?.modelName} was just booked by someone else
                </Dialog.Title>
                <Dialog.Description style={{ color: 'var(--text-2)' }}>
                  Every unit is taken for {rangeLabel}. Nothing was booked, your kit is still saved,
                  and nobody was double-booked.
                </Dialog.Description>
              </div>
            </div>
            <div className="stack" style={{ ['--gap' as string]: '10px' }}>
              <span className="muted" style={{ fontWeight: 700, fontSize: 13 }}>
                Ways to keep your plan
              </span>
              {state.conflict?.nextWindow && (
                <Link
                  className="option best"
                  href={`/?${new URLSearchParams({ from: state.conflict.nextWindow.from, to: state.conflict.nextWindow.to })}`}
                  onClick={() => setOpen(false)}
                >
                  <span className="option-icon">
                    <Icon name="calendar" />
                  </span>
                  <span className="grow">
                    <strong>Move to {state.conflict.nextWindow.label}</strong>
                    <small>
                      The next time {modelId ? 'it is' : 'every item in your kit is'} free
                    </small>
                  </span>
                </Link>
              )}
              {state.conflict?.alternatives.map((a) => (
                <Link
                  key={a.slug}
                  className="option"
                  href={`/models/${a.slug}?${back}`}
                  onClick={() => setOpen(false)}
                >
                  <span className="option-icon">
                    <Icon name="arrow" />
                  </span>
                  <span className="grow">
                    <strong>Try the {a.name}</strong>
                    <small>{a.freeUnits} free for your dates</small>
                  </span>
                </Link>
              ))}
              <Dialog.Close className="option">
                <span className="option-icon">
                  <Icon name="back" />
                </span>
                <span className="grow">
                  <strong>{modelId ? 'Pick other dates' : 'Change my kit'}</strong>
                  <small>
                    {modelId
                      ? 'Keep browsing from here'
                      : `Remove ${state.conflict?.modelName} and book the rest`}
                  </small>
                </span>
              </Dialog.Close>
            </div>
            <details
              className="disclosure"
              style={{ borderBottom: 0, borderTop: '1px solid var(--line-soft)', fontSize: 13 }}
            >
              <summary>Why did this happen?</summary>
              <p className="muted" style={{ marginTop: 10 }}>
                Two bookings for the same unit and time reached the server together. The database
                accepts only one booking per unit per time slot, so the second one was refused
                instead of creating a clash at the counter.
              </p>
            </details>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

type KitItem = { id: string; name: string; photoUrl: string; cat: string };

/** The floating kit bar: what you picked, your dates, and the one next action. */
export function KitTray({
  items,
  from,
  to,
  rangeLabel,
  signedIn,
}: {
  items: KitItem[];
  from: string;
  to: string;
  rangeLabel: string;
  signedIn: boolean;
}) {
  if (!items.length) return null;
  const label =
    items.length === 1 ? 'Book it' : items.length === 2 ? 'Book both' : `Book all ${items.length}`;
  const back = new URLSearchParams({ from, to }).toString();
  return (
    <section className="kit-tray" aria-label="Your kit" aria-live="polite">
      <span className="thumbs" aria-hidden="true">
        {items.slice(0, 4).map((i) => (
          <span
            key={i.id}
            className="spot thumb"
            data-cat={i.cat}
            style={{ ['--size' as string]: '42px' }}
          >
            <Image src={i.photoUrl} alt="" width={84} height={84} />
          </span>
        ))}
      </span>
      <span>
        <strong>{items.length === 1 ? '1 item' : `${items.length} items`}</strong>
        <span className="sr-only">: {items.map((i) => i.name).join(', ')}</span> · {rangeLabel}
      </span>
      <form action={clearKitAction}>
        <button className="clear" type="submit" aria-label="Empty your kit">
          Clear
        </button>
      </form>
      {signedIn ? (
        <BookForm from={from} to={to} rangeLabel={rangeLabel} label={label} />
      ) : (
        <Link className="button primary" href={`/login?next=${encodeURIComponent(`/?${back}`)}`}>
          Sign in to book
        </Link>
      )}
    </section>
  );
}
