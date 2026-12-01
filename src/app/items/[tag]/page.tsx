import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { items } from '@/server/services/items';
import { custody } from '@/server/services/custody';
import { getCurrentUser } from '@/server/auth/current-user';
import { DomainError } from '@/domain/errors';
import { tagSchema } from '@/lib/schemas';
import { env } from '@/lib/env';
import { formatLab, localInput } from '@/lib/time';
import { ActionForm, Field, SubmitButton } from '@/components/forms';
import { reserveAction } from '@/app/actions';
import { StatusChip } from '@/components/item-card';
import { Icon } from '@/components/icons';
import { Empty } from '@/components/empty';
const eventTitles: Record<string, string> = {
  ITEM_CREATED: 'Added to the shelf',
  RESERVED: 'Reservation confirmed',
  RESERVATION_CANCELLED: 'Reservation cancelled',
  CHECKED_OUT: 'Checked out',
  RETURNED: 'Returned to the lab',
  CONDITION_RECORDED: 'Condition recorded',
  MAINTENANCE_STARTED: 'Moved into maintenance',
  MAINTENANCE_ENDED: 'Back on the shelf',
  ITEM_UPDATED: 'Item details updated',
};
export default async function ItemPage({ params }: { params: Promise<{ tag: string }> }) {
  const parsed = tagSchema.safeParse((await params).tag);
  if (!parsed.success) notFound();
  const actor = await getCurrentUser();
  const item = await items.getByTag(actor, parsed.data).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
  const timeline = actor ? await custody.timelineForItem(actor, item.id) : [];
  const start = item.formWindow.startsAt,
    end = item.formWindow.endsAt;
  return (
    <main id="main-content">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link href="/">Catalogue</Link>
        <span aria-hidden="true">/</span>
        <span>{item.category.name}</span>
      </nav>
      <div className="item-detail">
        <div>
          <div className="detail-photo">
            <Image
              src={item.photoUrl}
              alt={`${item.name} — representative catalogue photograph`}
              fill
              sizes="(max-width: 899px) 100vw, 50vw"
              priority
            />
          </div>
          {item.photoCredit && (
            <details className="credit">
              <summary>Photo credit &amp; licence</summary>
              <p>{item.photoCredit}</p>
              <a className="text-link" href="/catalogue/CREDITS.md">
                Catalogue photo sources
              </a>
            </details>
          )}
        </div>
        <div className="item-info">
          <div className="item-intro">
            <span className="eyebrow">{item.category.name}</span>
            <span className="asset-tag">{item.assetTag}</span>
          </div>
          <h1>{item.name}</h1>
          <StatusChip status={item.status} />
          <p className="item-description">{item.description}</p>
          <dl className="specs">
            {[
              ['Brand', item.brand],
              ['Model', item.model],
              ['Location', item.location.name],
              [
                'Current condition',
                item.currentCondition[0] + item.currentCondition.slice(1).toLowerCase(),
              ],
              ['Serial number', item.serialNumber ?? 'Not recorded'],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className={label === 'Serial number' ? 'mono' : undefined}>{value}</dd>
              </div>
            ))}
          </dl>
          <section className="availability" aria-label="14-day availability">
            <h2 className="section-label">
              The next 14 days <span className="muted">{env.LAB_TIMEZONE}</span>
            </h2>
            <ol className="availability-strip">
              {item.availability.map((day) => (
                <li
                  className={day.booked ? 'booked' : ''}
                  key={day.date}
                  aria-label={`${day.date}: ${day.booked ? 'Booked' : 'Free'}`}
                >
                  <span>{day.label}</span>
                  <span aria-hidden="true">{day.booked ? '╱' : '·'}</span>
                </li>
              ))}
            </ol>
            <p className="availability-legend">
              Hatched days have a booking. Choose times below to reserve a free window.
            </p>
          </section>
          {item.openLoan && (
            <p className="feedback" style={{ marginBottom: 20 }}>
              Currently checked out · Due {formatLab(item.openLoan.dueAt, env.LAB_TIMEZONE)}. The
              desk must receive it before the next checkout.
            </p>
          )}
          <section className="reserve-panel">
            <h2>
              {actor?.role === 'MANAGER' ? 'Ready for the desk' : 'Make it part of your plan.'}
            </h2>
            <p className="muted">Times are in {env.LAB_TIMEZONE}. Up to 14 days per reservation.</p>
            {actor?.role === 'MANAGER' ? (
              <Link className="button primary" href={`/desk?tag=${item.assetTag}`}>
                Open at the desk <Icon name="arrow" />
              </Link>
            ) : item.state !== 'ACTIVE' ? (
              <p className="feedback">
                This item is {item.state === 'MAINTENANCE' ? 'in maintenance' : 'retired'} and can’t
                be reserved.
              </p>
            ) : actor ? (
              <ActionForm action={reserveAction}>
                <input type="hidden" name="itemId" value={item.id} />
                <input type="hidden" name="tag" value={item.assetTag} />
                <div className="field-row">
                  <Field
                    name="startsAt"
                    label="Pickup time"
                    type="datetime-local"
                    required
                    defaultValue={localInput(start, env.LAB_TIMEZONE)}
                  />
                  <Field
                    name="endsAt"
                    label="Return time"
                    type="datetime-local"
                    required
                    defaultValue={localInput(end, env.LAB_TIMEZONE)}
                  />
                </div>
                <SubmitButton pendingText="Reserving…">
                  Reserve this item <Icon name="arrow" size={16} />
                </SubmitButton>
                <Link className="text-link" href="/me">
                  View My loans
                </Link>
              </ActionForm>
            ) : (
              <Link className="button primary" href={`/login?next=/items/${item.assetTag}`}>
                Sign in to reserve <Icon name="arrow" />
              </Link>
            )}
          </section>
        </div>
      </div>
      <section className="timeline-section" aria-labelledby="custody-heading">
        <p className="eyebrow">Every handover, accounted for</p>
        <h2 id="custody-heading" style={{ marginTop: 12 }}>
          The custody story.
        </h2>
        {!actor ? (
          <Empty
            title="A history worth keeping."
            href={`/login?next=/items/${item.assetTag}`}
            link="Sign in to view history"
          >
            Custody events are recorded at every step. Sign in to view the timeline.
          </Empty>
        ) : timeline.length ? (
          <ol className="timeline">
            {timeline.map((entry) => (
              <li key={entry.id}>
                <span className="timeline-icon">
                  <Icon
                    name={
                      entry.type.includes('MAINTENANCE')
                        ? 'tool'
                        : entry.type === 'RESERVED'
                          ? 'clock'
                          : 'check'
                    }
                    size={15}
                  />
                </span>
                <div>
                  <h3>
                    {eventTitles[entry.type] ?? entry.type}
                    {entry.grade ? ` · ${entry.grade[0] + entry.grade.slice(1).toLowerCase()}` : ''}
                  </h3>
                  <p>
                    {entry.actor}
                    {entry.subject && entry.subject !== entry.actor ? ` · ${entry.subject}` : ''}
                  </p>
                  {entry.notes && <p style={{ marginTop: 5 }}>{entry.notes}</p>}
                  {entry.photoUrl && (
                    <a className="text-link" href={entry.photoUrl} target="_blank" rel="noreferrer">
                      View condition photo
                    </a>
                  )}
                  <time dateTime={entry.occurredAt.toISOString()}>
                    {formatLab(entry.occurredAt, env.LAB_TIMEZONE)}
                  </time>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <Empty title="A fresh page in the lab.">The first handover will appear here.</Empty>
        )}
      </section>
    </main>
  );
}
