import Link from 'next/link';
import { z } from 'zod';
import { requireManager } from '@/server/auth/current-user';
import { desk } from '@/server/services/desk';
import { bookings, type BookingDetail } from '@/server/services/bookings';
import { users } from '@/server/services/users';
import { DomainError } from '@/domain/errors';
import { scannedTarget } from '@/domain/qr';
import { env } from '@/lib/env';
import { formatShort, localInput } from '@/lib/time';
import { checkInAction, checkoutAction, handoverAction, maintenanceAction } from '@/app/actions';
import { ActionForm, ConditionFields, Field, SubmitButton } from '@/components/forms';
import { PhotoField } from '@/components/photo-field';
import { Scanner } from '@/components/scanner';
import { Spot, KeyTag, GradeBadge } from '@/components/spot';
import { Tour } from '@/components/tour';
import { Icon } from '@/components/icons';

export const metadata = { title: 'Today at the desk' };

const time = (d: Date, tz: string) => formatShort(d, tz).split(', ')[1];

function Stepper({ step }: { step: 1 | 2 | 3 | 4 }) {
  const steps = ['Person', 'Condition', 'What’s in the bag', 'Hand over'];
  return (
    <ol className="stepper" aria-label="Handover steps">
      {steps.map((s, i) => (
        <li
          key={s}
          className={i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''}
          aria-current={i + 1 === step ? 'step' : undefined}
        >
          {i + 1} · {s}
          {i + 1 < step ? ' ✓' : ''}
        </li>
      ))}
    </ol>
  );
}

function BookingPanel({ booking, tz, now }: { booking: BookingDetail; tz: string; now: Date }) {
  const toHand = booking.reservations.filter((r) => r.status === 'BOOKED');
  const out = booking.reservations.filter(
    (r) => r.status === 'CHECKED_OUT' && r.loan && !r.loan.returnedAt,
  );
  const pickup = toHand.length > 0;
  const first = booking.user.name.split(' ')[0];
  return (
    <section aria-labelledby="hand-h" className="handover">
      <div className="row" style={{ ['--gap' as string]: '16px', flexWrap: 'nowrap' }}>
        <span
          className="avatar"
          data-cat="cameras"
          style={{ width: 56, height: 56 }}
          aria-hidden="true"
        >
          {booking.user.name
            .split(' ')
            .map((n) => n[0])
            .join('')
            .slice(0, 2)}
        </span>
        <div>
          <h1 id="hand-h" className="display-l">
            {pickup
              ? `${booking.user.name} is picking up ${toHand.length} ${toHand.length === 1 ? 'item' : 'items'}`
              : out.length
                ? `${first} has ${out.length} ${out.length === 1 ? 'item' : 'items'} to bring back`
                : `${booking.code} is complete`}
          </h1>
          <span className="muted">
            Booking {booking.code} · {formatShort(booking.startsAt, tz)} →{' '}
            {formatShort(booking.endsAt, tz)}
          </span>
        </div>
      </div>
      {pickup && <Stepper step={2} />}
      {toHand.map((r) => (
        <div key={r.id} className="unit-card">
          <Spot
            cat={r.item.model.category.slug}
            src={r.item.model.photoUrl}
            alt={r.item.model.name}
            size={150}
          />
          <div className="grow stack" style={{ ['--gap' as string]: '12px', flex: '1 1 320px' }}>
            <div className="row">
              <h2 className="title-s">{r.item.model.name}</h2>
              <KeyTag tag={r.item.assetTag} cat={r.item.model.category.slug} />
              <GradeBadge grade={r.item.currentCondition} />
            </div>
            <p className="muted" style={{ fontSize: 13 }}>
              <strong style={{ color: 'var(--text)' }}>In the bag:</strong>{' '}
              {r.item.model.inTheBag || 'See the label on the case.'} · {r.item.location.name}
            </p>
            <ActionForm action={handoverAction}>
              <input type="hidden" name="reservationId" value={r.id} />
              <input type="hidden" name="code" value={booking.code} />
              <input type="hidden" name="dueAt" value={r.endsAt.toISOString()} />
              <input type="hidden" name="tag" value={r.item.assetTag} />
              <ConditionFields legend="Condition going out" />
              <div className="row">
                <SubmitButton pendingText="Handing over…">Hand over {r.item.assetTag}</SubmitButton>
                <span className="muted" style={{ fontSize: 13 }}>
                  Due back {formatShort(r.endsAt, tz)}
                </span>
              </div>
            </ActionForm>
          </div>
        </div>
      ))}
      {out.map((r) => (
        <div key={r.id} className="unit-card">
          <Spot
            cat={r.item.model.category.slug}
            src={r.item.model.photoUrl}
            alt={r.item.model.name}
            size={150}
          />
          <div className="grow stack" style={{ ['--gap' as string]: '12px', flex: '1 1 320px' }}>
            <div className="row">
              <h2 className="title-s">{r.item.model.name}</h2>
              <KeyTag tag={r.item.assetTag} cat={r.item.model.category.slug} />
              {+r.loan!.dueAt < +now && <span className="badge damaged">Late</span>}
            </div>
            <ActionForm action={checkInAction}>
              <input type="hidden" name="loanId" value={r.loan!.id} />
              <input type="hidden" name="code" value={booking.code} />
              <input type="hidden" name="tag" value={r.item.assetTag} />
              <ConditionFields legend="Condition coming back" />
              <PhotoField label="Photo of any damage (optional)" />
              <SubmitButton pendingText="Checking in…">Check in {r.item.assetTag}</SubmitButton>
            </ActionForm>
          </div>
        </div>
      ))}
      {!pickup && !out.length && (
        <div className="empty-state">
          <h2>Nothing left to do for {booking.code}</h2>
          <p>Every item has been handed over and returned, or the booking was cancelled.</p>
        </div>
      )}
    </section>
  );
}

export default async function Desk({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireManager();
  const q = z
    .object({ code: z.string().max(40).optional(), tag: z.string().max(200).optional() })
    .catch({})
    .parse(await searchParams);
  const tz = env.LAB_TIMEZONE;
  // The header field and the scanner accept tags, pass codes and label/pass URLs.
  // (No redirects here: once the page streams, a redirect becomes a meta refresh.)
  const target = q.tag ? scannedTarget(q.tag, env.APP_URL) : null;
  const today = await desk.today(actor);
  // With nothing selected, show the next pickup. The handover forms carry its code and return
  // to /desk?code=…, so the selection stays put while the manager works through it.
  const code =
    q.code ??
    target?.code ??
    (q.tag ? undefined : today.agenda.find((r) => r.kind === 'Pickup' && r.code)?.code);
  const tag = target?.tag ?? q.tag?.trim().toUpperCase();
  let booking: BookingDetail | null = null,
    unit: Awaited<ReturnType<typeof desk.detail>> | null = null,
    problem = '';
  try {
    if (code) booking = await bookings.getByCode(actor, code);
    else if (tag) unit = await desk.detail(actor, tag);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    problem = q.tag
      ? `No item or pass matches “${q.tag}”. Check the label and try again.`
      : `No booking ${code}.`;
  }
  const borrowers =
    unit && !unit.loans.length && unit.state === 'ACTIVE' ? await users.borrowers(actor) : [];
  const s = today.stats;
  return (
    <>
      <main
        id="main-content"
        className="wrap stack"
        style={{ ['--gap' as string]: '20px', paddingTop: 24, paddingBottom: 120 }}
      >
        <ul className="stats" aria-label="The lab right now">
          <li className="stat">
            <strong>{s.outNow}</strong>
            <span>
              Out now<small>items with borrowers</small>
            </span>
          </li>
          <li className="stat signal">
            <strong>{s.pickupsToday}</strong>
            <span>
              Pickups today
              <small>
                {s.nextPickupAt ? `next at ${time(s.nextPickupAt, tz)}` : 'none still to come'}
              </small>
            </span>
          </li>
          <li className={`stat ${s.late ? 'late' : ''}`}>
            <strong>{s.late}</strong>
            <span>
              Late<small>{s.lateNote}</small>
            </span>
          </li>
          <li className="stat busy">
            <strong>{s.inRepair}</strong>
            <span>
              Being repaired<small>{s.repairNote}</small>
            </span>
          </li>
        </ul>

        <div className="desk-layout">
          <section aria-labelledby="day-h" className="agenda">
            <div className="stack" style={{ padding: '0 20px 14px', ['--gap' as string]: '4px' }}>
              <h2 id="day-h" className="display-m">
                {new Intl.DateTimeFormat('en-GB', {
                  timeZone: tz,
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                }).format(today.now)}
              </h2>
              <span className="muted" style={{ fontSize: 14 }}>
                {today.agenda.filter((r) => r.kind === 'Pickup').length} pickups ·{' '}
                {today.agenda.filter((r) => r.kind === 'Return').length} returns ·{' '}
                <span style={{ color: s.late ? 'var(--late)' : undefined, fontWeight: 700 }}>
                  {s.late} late
                </span>
              </span>
            </div>
            <div className="stack" style={{ padding: '0 20px 14px', ['--gap' as string]: '8px' }}>
              <Scanner appUrl={env.APP_URL} />
              <form
                action="/desk"
                className="row"
                style={{ ['--gap' as string]: '8px', flexWrap: 'nowrap' }}
              >
                <label htmlFor="desk-tag" className="sr-only">
                  Asset tag or pass code
                </label>
                <input
                  id="desk-tag"
                  name="tag"
                  className="input"
                  placeholder="LS-0003 or BK-…"
                  autoComplete="off"
                />
                <button className="button secondary" type="submit">
                  Open
                </button>
              </form>
            </div>
            {today.agenda.length === 0 ? (
              <p className="muted" style={{ padding: '8px 20px 16px' }}>
                No pickups or returns left today.
              </p>
            ) : (
              <ol>
                {today.agenda.map((r) => {
                  const href = r.code ? `/desk?code=${r.code}` : `/desk?tag=${r.units[0].assetTag}`;
                  const current = r.code ? r.code === code : r.units[0].assetTag === unit?.assetTag;
                  return (
                    <li key={r.key}>
                      <Link
                        href={href}
                        aria-current={current ? 'true' : undefined}
                        className={r.kind === 'Late' ? 'late' : ''}
                      >
                        <span className="time">{r.kind === 'Late' ? 'Late' : time(r.at, tz)}</span>
                        <Spot cat={r.units[0].category} src={r.units[0].photoUrl} size={48} />
                        <span style={{ minWidth: 0 }}>
                          <strong>
                            {r.who.name}
                            <span className="kind">{r.kind === 'Late' ? 'Return' : r.kind}</span>
                          </strong>
                          <span
                            className="muted ellipsis"
                            style={{ display: 'block', fontSize: 13 }}
                          >
                            {r.units.map((u) => u.name).join(' + ')}
                            {r.kind === 'Late' ? ` · was due ${formatShort(r.at, tz)}` : ''}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
            {today.maintenance.length > 0 && (
              <div
                className="stack"
                style={{
                  padding: '14px 20px 6px',
                  ['--gap' as string]: '8px',
                  borderTop: '1px solid var(--line-soft)',
                }}
              >
                <span className="muted" style={{ fontWeight: 700, fontSize: 13 }}>
                  Being repaired
                </span>
                <div className="row" style={{ ['--gap' as string]: '6px' }}>
                  {today.maintenance.map((m) => (
                    <Link
                      key={m.id}
                      href={`/desk?tag=${m.assetTag}`}
                      className="keytag"
                      style={{ background: 'var(--late-bg)', color: 'var(--late)' }}
                    >
                      {m.assetTag}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>

          {problem ? (
            <section className="handover">
              <p className="feedback error" role="alert">
                {problem}
              </p>
            </section>
          ) : booking ? (
            <BookingPanel booking={booking} tz={tz} now={today.now} />
          ) : unit ? (
            <section className="handover" aria-labelledby="unit-h">
              <div className="unit-card">
                <Spot cat={unit.category.slug} src={unit.photoUrl} alt={unit.name} size={150} />
                <div
                  className="grow stack"
                  style={{ ['--gap' as string]: '12px', flex: '1 1 320px' }}
                >
                  <div className="row">
                    <h1 id="unit-h" className="display-m">
                      {unit.name}
                    </h1>
                    <KeyTag tag={unit.assetTag} cat={unit.category.slug} />
                    <GradeBadge grade={unit.currentCondition} />
                  </div>
                  <p className="muted">
                    {unit.location.name} ·{' '}
                    <Link className="text-link" href={`/items/${unit.assetTag}`}>
                      History
                    </Link>{' '}
                    ·{' '}
                    <Link className="text-link" href={`/desk/items/${unit.assetTag}/edit`}>
                      Edit
                    </Link>
                  </p>
                  {unit.loans[0] ? (
                    <ActionForm action={checkInAction}>
                      <p>
                        With <strong>{unit.loans[0].borrower.name}</strong>, due{' '}
                        {formatShort(unit.loans[0].dueAt, tz)}
                        {+unit.loans[0].dueAt < +today.now && (
                          <span className="badge damaged" style={{ marginLeft: 8 }}>
                            Late
                          </span>
                        )}
                      </p>
                      <input type="hidden" name="loanId" value={unit.loans[0].id} />
                      <input type="hidden" name="tag" value={unit.assetTag} />
                      <ConditionFields legend="Condition coming back" />
                      <PhotoField label="Photo of any damage (optional)" />
                      <SubmitButton pendingText="Checking in…">
                        Check in {unit.assetTag}
                      </SubmitButton>
                    </ActionForm>
                  ) : unit.state !== 'ACTIVE' ? (
                    <ActionForm action={maintenanceAction}>
                      <p className="status-banner warn">
                        {unit.state === 'MAINTENANCE'
                          ? 'Being repaired. It can’t be booked or handed over.'
                          : 'Retired.'}
                      </p>
                      <input type="hidden" name="itemId" value={unit.id} />
                      <input type="hidden" name="tag" value={unit.assetTag} />
                      <input type="hidden" name="maintenance" value="false" />
                      {unit.state === 'MAINTENANCE' && (
                        <SubmitButton variant="secondary">Mark as repaired</SubmitButton>
                      )}
                    </ActionForm>
                  ) : (
                    <>
                      {unit.reservations.length > 0 && (
                        <div className="stack" style={{ ['--gap' as string]: '8px' }}>
                          <span style={{ fontWeight: 700 }}>Booked</span>
                          {unit.reservations.slice(0, 3).map((r) => (
                            <Link
                              key={r.id}
                              className="option"
                              href={r.booking ? `/desk?code=${r.booking.code}` : '#'}
                            >
                              <span className="grow">
                                <strong>{r.user.name}</strong>
                                <small>
                                  {formatShort(r.startsAt, tz)} → {formatShort(r.endsAt, tz)}{' '}
                                  {r.booking ? `· ${r.booking.code}` : ''}
                                </small>
                              </span>
                              <Icon name="chevron" />
                            </Link>
                          ))}
                        </div>
                      )}
                      <details className="disclosure">
                        <summary>Walk-up: hand it to someone without a booking</summary>
                        <ActionForm action={checkoutAction}>
                          <input type="hidden" name="itemId" value={unit.id} />
                          <input type="hidden" name="tag" value={unit.assetTag} />
                          <div className="field-row">
                            <Field
                              name="borrowerId"
                              label="Borrower"
                              required
                              options={[
                                { value: '', label: 'Choose a borrower' },
                                ...borrowers.map((b) => ({ value: b.id, label: b.name })),
                              ]}
                            />
                            <Field
                              name="dueAt"
                              label="Due back"
                              type="datetime-local"
                              required
                              defaultValue={localInput(new Date(+today.now + 4 * 3600000), tz)}
                            />
                          </div>
                          <ConditionFields legend="Condition going out" />
                          <SubmitButton variant="secondary" pendingText="Handing over…">
                            Hand over {unit.assetTag}
                          </SubmitButton>
                        </ActionForm>
                      </details>
                      <ActionForm action={maintenanceAction}>
                        <input type="hidden" name="itemId" value={unit.id} />
                        <input type="hidden" name="tag" value={unit.assetTag} />
                        <input type="hidden" name="maintenance" value="true" />
                        <SubmitButton variant="quiet">Send for repair</SubmitButton>
                      </ActionForm>
                    </>
                  )}
                </div>
              </div>
            </section>
          ) : (
            <section className="handover">
              <div className="empty-state">
                <h2>Scan a label or a pickup pass</h2>
                <p>
                  Or pick someone from today’s list. Everything you do here is written to the item’s
                  history.
                </p>
              </div>
            </section>
          )}
        </div>
      </main>
      <Tour viewer={{ role: actor.role, name: actor.name }} side="right" />
    </>
  );
}
