import Link from 'next/link';
import { requireUser } from '@/server/auth/current-user';
import { bookings } from '@/server/services/bookings';
import { formatShort } from '@/lib/time';
import { env } from '@/lib/env';
import { Spot } from '@/components/spot';
import { Tour } from '@/components/tour';
import { Icon } from '@/components/icons';

export const metadata = { title: 'My bookings' };

const sections = [
  { key: 'Now', title: 'With you now', empty: 'Nothing checked out right now.' },
  {
    key: 'Upcoming',
    title: 'Coming up',
    empty: 'No bookings yet. Pick dates on Browse and add gear to your kit.',
  },
  { key: 'Past', title: 'Past', empty: 'Your finished bookings will show here.' },
  { key: 'Cancelled', title: 'Cancelled', empty: '' },
] as const;

export default async function MyBookings() {
  const actor = await requireUser('/me');
  const rows = await bookings.listMine(actor);
  const tz = env.LAB_TIMEZONE;
  return (
    <>
      <main
        id="main-content"
        className="wrap stack"
        style={{ ['--gap' as string]: '28px', paddingTop: 36, paddingBottom: 80, maxWidth: 1040 }}
      >
        <div className="stack" style={{ ['--gap' as string]: '8px' }}>
          <h1 className="display-xl">My bookings</h1>
          <p className="muted">
            Show a pass at the Cage A counter to collect. Times are {tz.replace('_', ' ')} time.
          </p>
        </div>
        {sections.map((s) => {
          const list = rows.filter((r) => r.section === s.key);
          if (!list.length && !s.empty) return null;
          return (
            <section
              key={s.key}
              aria-labelledby={`sec-${s.key}`}
              className="stack"
              style={{ ['--gap' as string]: '12px' }}
            >
              <h2 id={`sec-${s.key}`} className="title-s">
                {s.title} <span className="muted">({list.length})</span>
              </h2>
              {list.length === 0 ? (
                <div className="empty-state" style={{ padding: 28 }}>
                  <p>{s.empty}</p>
                  {s.key === 'Upcoming' && (
                    <Link className="button primary" href="/">
                      Find gear
                    </Link>
                  )}
                </div>
              ) : (
                list.map((b) => {
                  const units = b.reservations.filter((r) =>
                    s.key === 'Cancelled' ? true : r.status !== 'CANCELLED',
                  );
                  const late = b.reservations.some(
                    (r) => r.loan && !r.loan.returnedAt && +r.loan.dueAt < Date.now(),
                  );
                  return (
                    <Link key={b.id} className="booking-row" href={`/bookings/${b.code}`}>
                      <span className="thumbs" aria-hidden="true">
                        {units.slice(0, 3).map((r) => (
                          <Spot
                            key={r.id}
                            cat={r.item.model.category.slug}
                            src={r.item.model.photoUrl}
                            size={56}
                          />
                        ))}
                      </span>
                      <span className="grow stack" style={{ ['--gap' as string]: '2px' }}>
                        <strong>{units.map((r) => r.item.model.name).join(' + ')}</strong>
                        <span className="muted" style={{ fontSize: 13 }}>
                          {formatShort(b.startsAt, tz)} → {formatShort(b.endsAt, tz)} · {b.code}
                        </span>
                      </span>
                      {late ? (
                        <span className="badge damaged">Late, please return</span>
                      ) : s.key === 'Upcoming' ? (
                        <span className="badge neutral">Pickup pass</span>
                      ) : null}
                      <Icon name="chevron" />
                    </Link>
                  );
                })
              )}
            </section>
          );
        })}
      </main>
      <Tour viewer={{ role: actor.role, name: actor.name }} />
    </>
  );
}
