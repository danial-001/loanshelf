import Link from 'next/link';
import { z } from 'zod';
import { requireManager } from '@/server/auth/current-user';
import { desk } from '@/server/services/desk';
import { users } from '@/server/services/users';
import { env } from '@/lib/env';
import { DomainError } from '@/domain/errors';
import { formatLab, localInput } from '@/lib/time';
import { Scanner } from '@/components/scanner';
import { DeskSheet } from '@/components/desk-sheet';
export default async function DeskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireManager();
  const query = z.object({ tag: z.string().max(50).catch('') }).parse(await searchParams);
  const dashboard = await desk.today(actor);
  let item: Awaited<ReturnType<typeof desk.detail>> | null = null,
    error = '';
  if (query.tag) {
    try {
      item = await desk.detail(actor, query.tag);
    } catch (caught) {
      if (caught instanceof DomainError || caught instanceof z.ZodError)
        error =
          caught instanceof DomainError ? caught.message : 'Use an asset tag such as LS-0001.';
      else throw caught;
    }
  }
  const borrowers = item ? await users.borrowers(actor) : [];
  const now = new Date();
  const reservation = item?.reservations.find((r) => +r.startsAt <= +now && +r.endsAt > +now);
  const columns = [
    {
      title: 'Pickups today',
      empty: 'No pickups today. A little breathing room at the desk.',
      entries: dashboard.pickups.map((r) => ({
        id: r.id,
        item: r.item,
        person: r.user.name,
        date: r.startsAt,
        overdue: false,
      })),
    },
    {
      title: 'Returns today',
      empty: 'No returns scheduled today.',
      entries: dashboard.returns.map((l) => ({
        id: l.id,
        item: l.item,
        person: l.borrower.name,
        date: l.dueAt,
        overdue: false,
      })),
    },
    {
      title: 'Overdue',
      empty: 'Everything is on time. Thank you for keeping it moving.',
      entries: dashboard.overdue.map((l) => ({
        id: l.id,
        item: l.item,
        person: `${l.borrower.name} · Contact borrower`,
        date: l.dueAt,
        overdue: true,
      })),
    },
    {
      title: 'In maintenance',
      empty: 'All equipment is ready for its next chapter.',
      entries: dashboard.maintenance.map((i) => ({
        id: i.id,
        item: i,
        person: 'Awaiting inspection',
        date: null,
        overdue: false,
      })),
    },
  ];
  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Media &amp; Imaging Lab / Desk</p>
          <h1>Keep good things moving.</h1>
          <p className="muted">
            The day at a glance. Every handover, recorded. Times in {env.LAB_TIMEZONE}.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link href="/desk/labels" className="button secondary">
            Print labels
          </Link>
          <Link href="/desk/items/new" className="button primary">
            Add an item +
          </Link>
        </div>
      </div>
      <section className="scanner-card" aria-label="Find equipment at the desk">
        <div className="scanner-copy">
          <h2>Start with the tag.</h2>
          <p>Scan the label or type its asset tag to check out, return or inspect an item.</p>
        </div>
        <Scanner appUrl={env.APP_URL} />
        <form className="tag-lookup" action="/desk">
          <div className="field">
            <label htmlFor="desk-tag">Asset tag</label>
            <input
              id="desk-tag"
              name="tag"
              className="mono"
              defaultValue={query.tag}
              placeholder="LS-0001"
              maxLength={7}
              autoComplete="off"
              autoCapitalize="characters"
              required
              aria-describedby={error ? 'tag-error' : undefined}
            />
          </div>
          <button type="submit" className="button primary">
            Look up →
          </button>
        </form>
      </section>
      {error && (
        <p className="feedback error" id="tag-error" role="alert" style={{ marginBottom: 24 }}>
          {error}
        </p>
      )}
      <div className="desk-grid">
        {columns.map((column) => (
          <section className="desk-column" key={column.title} aria-label={column.title}>
            <h2>
              {column.title}
              <span>{column.entries.length}</span>
            </h2>
            {column.entries.length ? (
              column.entries.map((entry) => (
                <Link
                  key={entry.id}
                  className={`desk-card ${entry.overdue ? 'overdue' : ''}`}
                  href={`/desk?tag=${entry.item.assetTag}`}
                >
                  <span className="asset-tag">{entry.item.assetTag}</span>
                  <h3>{entry.item.model.name}</h3>
                  <p>{entry.person}</p>
                  {entry.date && (
                    <time dateTime={entry.date.toISOString()}>
                      {formatLab(entry.date, env.LAB_TIMEZONE)}
                    </time>
                  )}
                </Link>
              ))
            ) : (
              <p className="column-empty">{column.empty}</p>
            )}
          </section>
        ))}
      </div>
      {item && (
        <DeskSheet
          item={item}
          borrowers={borrowers}
          due={localInput(new Date(+now + 4 * 3600000), env.LAB_TIMEZONE)}
          timeZone={env.LAB_TIMEZONE}
          reservation={
            reservation
              ? {
                  id: reservation.id,
                  name: reservation.user.name,
                  due: localInput(reservation.endsAt, env.LAB_TIMEZONE),
                }
              : null
          }
          openLoanDue={item.loans[0] ? formatLab(item.loans[0].dueAt, env.LAB_TIMEZONE) : undefined}
        />
      )}
    </main>
  );
}
