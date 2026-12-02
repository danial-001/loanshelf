import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { catalogue } from '@/server/services/catalogue';
import { custody } from '@/server/services/custody';
import { bookings } from '@/server/services/bookings';
import { getCurrentUser } from '@/server/auth/current-user';
import { DomainError } from '@/domain/errors';
import { env } from '@/lib/env';
import { KIT_COOKIE, parseKit } from '@/lib/kit';
import { formatDuration, formatShort, labLocalToUtc, localInput } from '@/lib/time';
import { toggleKitAction } from '@/app/actions';
import { Spot, KeyTag, GradeBadge } from '@/components/spot';
import { BookForm } from '@/components/kit-tray';
import { DateRange } from '@/components/date-range';
import { Icon } from '@/components/icons';

const eventText: Record<string, (subject: string | null) => string> = {
  ITEM_CREATED: () => 'Added to the catalogue',
  RESERVED: (s) =>
    `Booked by ${s === null ? 'someone' : s === 'You' ? 'you' : s.toLowerCase() === 'another borrower' ? 'another borrower' : s}`,
  RESERVATION_CANCELLED: () => 'Booking cancelled',
  CHECKED_OUT: (s) => `Handed to ${s ?? 'a borrower'}`,
  RETURNED: (s) => `Returned by ${s ?? 'a borrower'}`,
  CONDITION_RECORDED: () => 'Condition recorded',
  MAINTENANCE_STARTED: () => 'Sent for repair',
  MAINTENANCE_ENDED: () => 'Back from repair',
  ITEM_UPDATED: () => 'Details updated',
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: (await catalogue.modelName((await params).slug)) ?? 'Not found' };
}

export default async function ModelPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const q = z
    .object({
      from: z.string().max(30).optional(),
      to: z.string().max(30).optional(),
      unit: z.string().max(7).optional(),
    })
    .catch({})
    .parse(await searchParams);
  const tz = env.LAB_TIMEZONE;
  const user = await getCurrentUser();
  let window: { startsAt: Date; endsAt: Date } | undefined;
  try {
    if (q.from && q.to)
      window = { startsAt: labLocalToUtc(q.from, tz), endsAt: labLocalToUtc(q.to, tz) };
  } catch {
    window = undefined;
  }
  let model;
  try {
    model = await catalogue.getModel(user, { slug, ...window });
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
  const w = model.window;
  const from = localInput(w.startsAt, tz),
    to = localInput(w.endsAt, tz);
  const rangeLabel = `${formatShort(w.startsAt, tz)} → ${formatShort(w.endsAt, tz)}`;
  const cat = model.category.slug;
  const kit = user?.role === 'MANAGER' ? [] : parseKit((await cookies()).get(KIT_COOKIE)?.value);
  const inKit = kit.includes(model.id);
  const used = user?.role === 'BORROWER' ? await bookings.activeCount(user) : 0;
  const days = model.ribbonDays;
  const span = +days[days.length - 1].endsAt - +days[0].startsAt;
  const pct = (d: Date) => Math.min(100, Math.max(0, ((+d - +days[0].startsAt) / span) * 100));
  const historyUnit =
    model.units.find((u) => u.assetTag === q.unit) ??
    model.units.find((u) => u.assetTag === model.assignedTag) ??
    model.units[0];
  const history = user && historyUnit ? await custody.timelineForItem(user, historyUnit.id) : [];
  // Handover/return events carry their grade and notes in the CONDITION_RECORDED event written in the same transaction.
  const conditions = new Map(
    history
      .filter((h) => h.type === 'CONDITION_RECORDED')
      .map((h) => [+h.occurredAt, { grade: h.grade, notes: h.notes }]),
  );
  const borrowerView = user?.role !== 'MANAGER';
  const shown = history.filter((h) => h.type !== 'CONDITION_RECORDED').slice(0, 8);
  const tooLong = +w.endsAt - +w.startsAt > 14 * 86400000;
  const selected = (d: { startsAt: Date; endsAt: Date }) =>
    +d.startsAt < +w.endsAt && +d.endsAt > +w.startsAt;
  return (
    <>
      <main
        id="main-content"
        className="wrap stack"
        style={{ ['--gap' as string]: '40px', paddingTop: 22, paddingBottom: 120 }}
      >
        <nav aria-label="Breadcrumb" className="muted" style={{ fontSize: 14 }}>
          <Link href={`/?${new URLSearchParams({ from, to })}`}>Browse</Link> /{' '}
          {model.category.name}
        </nav>
        <div className="item-layout">
          <div className="stack" style={{ ['--gap' as string]: '10px' }}>
            <Spot cat={cat} src={model.photoUrl} alt={model.name} className="wide" priority>
              {model.freeUnits === 0 && (
                <span className="spot-badge">None free for these dates</span>
              )}
            </Spot>
            {model.photoCredit && (
              <p className="muted" style={{ fontSize: 12 }}>
                Photo: {model.photoCredit.split(' · ').slice(0, 2).join(' · ')}
              </p>
            )}
          </div>
          <div className="stack" style={{ ['--gap' as string]: '22px' }}>
            <div className="stack" style={{ ['--gap' as string]: '10px' }}>
              <span className="cat-label" data-cat={cat}>
                {model.category.name} · {model.brand}
              </span>
              <h1 className="display-l">{model.name}</h1>
              <p style={{ color: 'var(--text-2)', maxWidth: '56ch' }}>{model.description}</p>
            </div>
            <div className="row" style={{ ['--gap' as string]: '8px' }}>
              {model.units.map((u) => (
                <KeyTag
                  key={u.id}
                  tag={u.assetTag}
                  cat={cat}
                  href={`?${new URLSearchParams({ from, to, unit: u.assetTag })}#history`}
                />
              ))}
              <span className="muted" style={{ fontSize: 14 }}>
                {model.units.length} {model.units.length === 1 ? 'unit' : 'units'}
              </span>
            </div>

            <section
              className="panel stack"
              aria-labelledby="avail-h"
              style={{ ['--gap' as string]: '12px' }}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2 id="avail-h" className="title-s">
                  Availability
                </h2>
                <DateRange from={from} to={to} label={rangeLabel} timeZone={tz} />
              </div>
              <div className="ribbon-head" aria-hidden="true">
                <span />
                {days.map((d, i) => (
                  <span
                    key={d.date}
                    className={`${i % 7 >= 5 || ['Sat', 'Sun'].includes(d.label) ? 'we' : ''} ${selected(d) ? 'sel' : ''}`}
                  >
                    {d.label}
                    <b>{Number(d.date.slice(-2))}</b>
                  </span>
                ))}
              </div>
              {model.units.map((u) => (
                <div className="lane" key={u.id}>
                  <span className="lane-label">{u.assetTag}</span>
                  <div
                    className="lane-track"
                    role="img"
                    aria-label={
                      u.state === 'MAINTENANCE'
                        ? `${u.assetTag} is being repaired`
                        : `${u.assetTag}: ${u.bookings.length} bookings in the next 14 days`
                    }
                  >
                    {u.state === 'MAINTENANCE' ? (
                      <span className="seg repair" style={{ left: 0, width: '100%' }}>
                        Being repaired
                      </span>
                    ) : (
                      u.bookings.map((b) => (
                        <span
                          key={+b.startsAt}
                          className="seg"
                          style={{
                            left: `${pct(b.startsAt)}%`,
                            width: `${Math.max(1.5, pct(b.endsAt) - pct(b.startsAt))}%`,
                          }}
                        >
                          Booked
                        </span>
                      ))
                    )}
                    {borrowerView && u.assetTag === model.assignedTag && (
                      <span
                        className="seg mine"
                        style={{
                          left: `${pct(w.startsAt)}%`,
                          width: `${Math.max(2, pct(w.endsAt) - pct(w.startsAt))}%`,
                        }}
                      >
                        Your dates
                      </span>
                    )}
                  </div>
                </div>
              ))}
              <ul className="legend">
                <li>
                  <i className="mine" />
                  {borrowerView
                    ? `Your dates${model.assignedTag ? ` · ${model.assignedTag} would be yours` : ''}`
                    : 'Selected dates'}
                </li>
                <li>
                  <i />
                  Someone else’s booking
                </li>
              </ul>
            </section>

            {user?.role !== 'MANAGER' && (
              <section
                className={`panel stack ${model.freeUnits ? 'signal' : ''}`}
                aria-labelledby="sum-h"
                style={{ ['--gap' as string]: '14px' }}
              >
                <h2 id="sum-h" className="title-s">
                  {model.freeUnits ? 'Your booking' : 'Not free for these dates'}
                </h2>
                <dl className="facts">
                  <div>
                    <dt>Pick up</dt>
                    <dd>{formatShort(w.startsAt, tz)}</dd>
                  </div>
                  <div>
                    <dt>Return</dt>
                    <dd>{formatShort(w.endsAt, tz)}</dd>
                  </div>
                  <div>
                    <dt>Unit</dt>
                    <dd>
                      {model.assignedTag
                        ? `${model.assignedTag} (${model.assignedCondition?.[0]}${model.assignedCondition?.slice(1).toLowerCase()})`
                        : 'None free'}
                    </dd>
                  </div>
                </dl>
                <ul className="checks">
                  <li>
                    <Icon name={tooLong ? 'info' : 'check'} />
                    {formatDuration(+w.endsAt - +w.startsAt)},{' '}
                    {tooLong ? 'longer than the 14-day limit' : 'inside the 14-day limit'}
                  </li>
                  {user && (
                    <li>
                      <Icon name={used >= 3 ? 'info' : 'check'} />
                      {used >= 3
                        ? 'You already hold 3 bookings, the limit'
                        : `You’ll have ${used + 1} of your 3 allowed bookings`}
                    </li>
                  )}
                  <li>
                    <Icon name="info" />
                    Collect from the lab counter. Bring your student card.
                  </li>
                </ul>
                <div className="row">
                  {user && model.freeUnits ? (
                    <BookForm
                      from={from}
                      to={to}
                      rangeLabel={rangeLabel}
                      modelId={model.id}
                      label={`Book ${formatShort(w.startsAt, tz).split(',')[0]} → ${formatShort(w.endsAt, tz).split(',')[0]}`}
                      large
                    />
                  ) : !user ? (
                    <Link
                      className="button primary large"
                      href={`/login?next=${encodeURIComponent(`/models/${slug}?${new URLSearchParams({ from, to })}`)}`}
                    >
                      Sign in to book
                    </Link>
                  ) : null}
                  {(model.freeUnits > 0 || inKit) && (
                    <form action={toggleKitAction}>
                      <input type="hidden" name="modelId" value={model.id} />
                      <button className="button secondary large" type="submit" aria-pressed={inKit}>
                        {inKit ? 'In your kit ✓' : 'Add to kit'}
                      </button>
                    </form>
                  )}
                </div>
              </section>
            )}

            <div>
              <details className="disclosure">
                <summary>Specs</summary>
                <dl>
                  {model.specs.map((s) => (
                    <div key={s.label} style={{ display: 'contents' }}>
                      <dt>{s.label}</dt>
                      <dd>{s.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
              <details className="disclosure" open>
                <summary>In the bag</summary>
                <p style={{ marginTop: 10, color: 'var(--text-2)' }}>
                  {model.inTheBag || 'Ask at the counter.'}
                </p>
              </details>
            </div>
          </div>
        </div>

        {model.withs.length > 0 && (
          <section
            aria-labelledby="with-h"
            className="stack"
            style={{ ['--gap' as string]: '14px' }}
          >
            <div className="row" style={{ alignItems: 'baseline' }}>
              <h2 id="with-h" className="display-m">
                Often booked with
              </h2>
              <span className="muted" style={{ fontSize: 14 }}>
                Add them and book everything together.
              </span>
            </div>
            <ul className="with-list">
              {model.withs.map((m) => {
                const mine = kit.includes(m.id);
                return (
                  <li
                    key={m.id}
                    className="with-card"
                    style={mine ? { borderColor: 'var(--signal)' } : undefined}
                  >
                    <Spot cat={m.category} src={m.photoUrl} size={64} />
                    <span className="grow stack" style={{ ['--gap' as string]: '2px' }}>
                      <Link href={`/models/${m.slug}?${new URLSearchParams({ from, to })}`}>
                        {m.name}
                      </Link>
                      <span
                        className={`status ${m.freeUnits ? 'free' : m.inRepair ? 'out' : 'busy'}`}
                      >
                        {m.freeUnits
                          ? `${m.freeUnits} of ${m.units} free`
                          : m.inRepair
                            ? 'Being repaired'
                            : m.nextFreeAt
                              ? `Free from ${formatShort(m.nextFreeAt, tz).split(',')[0]}`
                              : 'Booked'}
                      </span>
                    </span>
                    {user?.role !== 'MANAGER' && (m.freeUnits > 0 || mine) && (
                      <form action={toggleKitAction}>
                        <input type="hidden" name="modelId" value={m.id} />
                        <button
                          type="submit"
                          className={`button small ${mine ? 'primary' : 'inverse'}`}
                          aria-pressed={mine}
                          aria-label={
                            mine ? `Remove ${m.name} from your kit` : `Add ${m.name} to your kit`
                          }
                        >
                          {mine ? '✓ In kit' : '+ Add'}
                        </button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section
          id="history"
          aria-labelledby="hist-h"
          className="stack"
          style={{ ['--gap' as string]: '16px' }}
        >
          <div className="row" style={{ alignItems: 'baseline' }}>
            <h2 id="hist-h" className="display-m">
              History of {historyUnit?.assetTag}
            </h2>
            <span className="muted" style={{ fontSize: 14 }}>
              Entries can’t be edited or deleted. The database refuses it.
            </span>
          </div>
          {!user ? (
            <div className="empty-state">
              <h2>Sign in to see who has had it</h2>
              <p>
                Every handover, return and condition check is recorded. Borrowers see their own name
                and “another borrower” for everyone else.
              </p>
              <Link
                className="button secondary"
                href={`/login?next=${encodeURIComponent(`/models/${slug}#history`)}`}
              >
                Sign in
              </Link>
            </div>
          ) : (
            <ol className="history">
              {shown.map((h) => {
                const handover = h.type === 'RETURNED' || h.type === 'CHECKED_OUT';
                const condition = handover ? conditions.get(+h.occurredAt) : undefined;
                const notes = h.notes ?? condition?.notes;
                return (
                  <li key={h.id}>
                    <span
                      aria-hidden="true"
                      className={`dot ${
                        h.type === 'CHECKED_OUT'
                          ? 'go'
                          : h.type === 'RETURNED'
                            ? condition?.grade === 'DAMAGED'
                              ? 'bad'
                              : 'back'
                            : h.type === 'MAINTENANCE_STARTED'
                              ? 'bad'
                              : ''
                      }`}
                    />
                    <span className="stack" style={{ ['--gap' as string]: '4px' }}>
                      <strong>
                        {(eventText[h.type] ?? (() => h.type))(
                          h.subject === user.name ? 'You' : h.subject,
                        )}
                      </strong>
                      {(notes || handover) && (
                        <span className="row" style={{ ['--gap' as string]: '8px' }}>
                          {handover && <GradeBadge grade={condition?.grade ?? null} />}
                          {notes && <span className="notes">“{notes}”</span>}
                        </span>
                      )}
                    </span>
                    <time dateTime={h.occurredAt.toISOString()}>
                      {formatShort(h.occurredAt, tz)}
                    </time>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    </>
  );
}
