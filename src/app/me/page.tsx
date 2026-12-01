import Image from 'next/image';
import Link from 'next/link';
import { requireUser } from '@/server/auth/current-user';
import { reservations } from '@/server/services/reservations';
import { formatLab } from '@/lib/time';
import { env } from '@/lib/env';
import { ActionForm, SubmitButton } from '@/components/forms';
import { cancelAction } from '@/app/actions';
import { Empty } from '@/components/empty';
export default async function MyLoans() {
  const actor = await requireUser('/me');
  const rows = await reservations.listMine(actor);
  const current = rows.filter((r) => r.section === 'Now'),
    upcoming = rows.filter((r) => r.section === 'Upcoming'),
    past = rows.filter((r) => r.section === 'Past');
  const sections = [
    { title: 'Now', rows: current, empty: 'Nothing checked out. Room for the next idea.' },
    { title: 'Upcoming', rows: upcoming, empty: 'Your next reservation belongs here.' },
    { title: 'Past', rows: past, empty: 'A clean slate. Your completed loans will appear here.' },
  ];
  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Your place on the shelf</p>
          <h1>My loans.</h1>
          <p className="muted">
            Hello, {actor.name.split(' ')[0]}. Here’s what’s with you and what’s next. Times in{' '}
            {env.LAB_TIMEZONE}.
          </p>
        </div>
        <Link href="/" className="button secondary">
          Browse equipment →
        </Link>
      </div>
      {sections.map((section) => (
        <section className="loan-section" key={section.title} aria-label={section.title}>
          <h2>
            {section.title}
            <span>{section.rows.length}</span>
          </h2>
          {section.rows.length ? (
            section.rows.map((row) => (
              <article className="loan-row" key={row.id}>
                <Link
                  className="loan-thumbnail"
                  href={`/items/${row.item.assetTag}`}
                  aria-label={`Open ${row.item.name}`}
                >
                  <Image src={row.item.photoUrl} alt={row.item.name} fill sizes="96px" />
                </Link>
                <div className="loan-copy">
                  <span className="asset-tag">{row.item.assetTag}</span>
                  <h3>
                    <Link href={`/items/${row.item.assetTag}`}>{row.item.name}</Link>
                  </h3>
                  <p className="loan-dates">
                    {row.loan && !row.loan.returnedAt
                      ? `Due ${formatLab(row.loan.dueAt, env.LAB_TIMEZONE)}${row.overdue ? ' · OVERDUE — please return to the desk' : ''}`
                      : `${formatLab(row.startsAt, env.LAB_TIMEZONE)} → ${formatLab(row.endsAt, env.LAB_TIMEZONE)}`}
                  </p>
                  <p className="muted" style={{ fontSize: 11 }}>
                    {row.status === 'CANCELLED'
                      ? 'Cancelled'
                      : row.loan?.returnedAt
                        ? 'Returned'
                        : row.status === 'BOOKED' && row.section === 'Past'
                          ? 'Pickup window ended'
                          : row.status === 'BOOKED'
                            ? 'Confirmed reservation'
                            : 'In your custody'}
                  </p>
                </div>
                {section.title === 'Upcoming' && (
                  <ActionForm action={cancelAction}>
                    <input type="hidden" name="reservationId" value={row.id} />
                    <input type="hidden" name="tag" value={row.item.assetTag} />
                    <SubmitButton variant="quiet" pendingText="Cancelling…">
                      Cancel reservation
                    </SubmitButton>
                  </ActionForm>
                )}
              </article>
            ))
          ) : (
            <Empty
              title={
                section.title === 'Now'
                  ? 'A little space for possibility.'
                  : section.title === 'Upcoming'
                    ? 'Something good is next.'
                    : 'Your story starts here.'
              }
            >
              {section.empty}
            </Empty>
          )}
        </section>
      ))}
    </main>
  );
}
