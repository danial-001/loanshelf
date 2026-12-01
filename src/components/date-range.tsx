'use client';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import * as Popover from '@radix-ui/react-popover';
import { Icon } from './icons';

/** The yellow date chip. Picking dates rewrites ?from=&to= so the page answers for them. */
export function DateRange({
  from,
  to,
  label,
  timeZone,
}: {
  from: string;
  to: string;
  label: string;
  timeZone: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  function apply(form: FormData) {
    const a = String(form.get('from') ?? ''),
      b = String(form.get('to') ?? '');
    if (!a || !b || b <= a) {
      setError('Return must be after pickup.');
      return;
    }
    const next = new URLSearchParams(params.toString());
    next.set('from', a);
    next.set('to', b);
    setOpen(false);
    router.push(`${path}?${next}`);
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="date-chip" aria-label={`Change dates, currently ${label}`}>
        <Icon name="calendar" />
        {label}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="popover" sideOffset={10} align="start">
          <p className="popover-title">When do you need it?</p>
          <form action={apply} className="stack" style={{ ['--gap' as string]: '12px' }}>
            <div className="field">
              <label htmlFor="range-from">Pick up</label>
              <input
                id="range-from"
                name="from"
                type="datetime-local"
                defaultValue={from}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="range-to">Return</label>
              <input id="range-to" name="to" type="datetime-local" defaultValue={to} required />
            </div>
            <p className="field-hint">
              Up to 14 days, starting within 60 days. Times are {timeZone.replace('_', ' ')} time.
            </p>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <div className="popover-actions">
              <Popover.Close className="button quiet" type="button">
                Cancel
              </Popover.Close>
              <button className="button primary small" type="submit">
                Show what’s free
              </button>
            </div>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
