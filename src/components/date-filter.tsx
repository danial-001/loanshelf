'use client';
import Link from 'next/link';
import * as Popover from '@radix-ui/react-popover';
import { Icon } from './icons';
export function DateFilter({
  from,
  to,
  timeZone,
  clearHref,
}: {
  from: string;
  to: string;
  timeZone: string;
  clearHref: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger className="button secondary date-filter" type="button">
        <Icon name="clock" />
        {from && to ? 'Dates selected' : 'Available between'}
        <span aria-hidden="true">⌄</span>
      </Popover.Trigger>
      <Popover.Portal forceMount>
        <Popover.Content
          forceMount
          aria-label="Available between"
          className="popover"
          align="end"
          sideOffset={12}
        >
          <h2 className="popover-title">Your borrowing window</h2>
          <p className="muted">All times in {timeZone}.</p>
          <div className="field">
            <label htmlFor="filter-from">Pickup</label>
            <input
              id="filter-from"
              name="from"
              type="datetime-local"
              defaultValue={from}
              form="catalogue-filters"
            />
          </div>
          <div className="field">
            <label htmlFor="filter-to">Return</label>
            <input
              id="filter-to"
              name="to"
              type="datetime-local"
              defaultValue={to}
              form="catalogue-filters"
            />
          </div>
          <div className="popover-actions">
            <Link className="text-link" href={clearHref}>
              Clear dates
            </Link>
            <button type="submit" form="catalogue-filters" className="button primary">
              Apply dates
            </button>
          </div>
          <Popover.Arrow style={{ fill: 'var(--card)' }} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
