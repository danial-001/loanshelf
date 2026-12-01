import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { bookings } from '@/server/services/bookings';
import { requireUser } from '@/server/auth/current-user';
import { DomainError } from '@/domain/errors';
import { env } from '@/lib/env';
import { formatShort } from '@/lib/time';
import { cancelBookingAction } from '@/app/actions';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Spot, GradeBadge } from '@/components/spot';
import { Tour } from '@/components/tour';
import { Icon } from '@/components/icons';

export const metadata = { title: 'Booking' };

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { code } = await params;
  const fresh = (await searchParams).new === '1';
  const user = await requireUser(`/bookings/${code}`);
  let booking;
  try {
    booking = await bookings.getByCode(user, code);
  } catch (error) {
    if (
      error instanceof DomainError &&
      (error.code === 'NOT_FOUND' || error.code === 'INVALID_INPUT')
    )
      notFound();
    throw error;
  }
  const tz = env.LAB_TIMEZONE;
  const qr = await QRCode.toString(new URL(`/p/${booking.code}`, env.APP_URL).toString(), {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'M',
    color: { dark: '#0D0F12', light: '#FFFFFF' },
  });
  const start = formatShort(booking.startsAt, tz);
  const live = booking.reservations.filter(
    (r) => r.status === 'BOOKED' || r.status === 'CHECKED_OUT',
  );
  const shown = live.length ? live : booking.reservations;
  const banner =
    booking.section === 'Upcoming'
      ? {
          cls: 'ok',
          text: fresh
            ? `Booked. ${shown.length === 1 ? 'It is' : `All ${shown.length} items are`} held for you.`
            : 'Booked and held for you.',
        }
      : booking.section === 'Now'
        ? {
            cls: 'warn',
            text: `Out with ${booking.user.name.split(' ')[0]} until ${formatShort(booking.endsAt, tz)}`,
          }
        : booking.section === 'Cancelled'
          ? { cls: 'off', text: 'This booking was cancelled.' }
          : { cls: 'off', text: 'Completed. Everything is back on the shelf.' };
  const heading =
    booking.section === 'Upcoming' ? (
      <>
        See you {start.split(' ')[0]}
        <br />
        at {start.split(', ')[1]}
      </>
    ) : booking.section === 'Now' ? (
      'Enjoy the shoot'
    ) : (
      `Booking ${booking.code}`
    );
  return (
    <>
      <main
        id="main-content"
        className="wrap"
        style={{ maxWidth: 1160, paddingTop: 40, paddingBottom: 80 }}
      >
        <div className="row" style={{ alignItems: 'flex-start', ['--gap' as string]: '36px' }}>
          <div className="stack grow" style={{ ['--gap' as string]: '22px', flex: '999 1 520px' }}>
            <p className={`status-banner ${banner.cls}`} role="status">
              <Icon name={booking.section === 'Upcoming' ? 'check' : 'info'} />
              {banner.text}
            </p>
            <h1 className="display-xl">{heading}</h1>
            {booking.section === 'Upcoming' && (
              <p style={{ color: 'var(--text-2)', maxWidth: '54ch' }}>
                Show this pass at the Cage A counter with your student card. The lab manager scans
                it, checks each item with you, and hands it over.
              </p>
            )}
            <ul
              className="stack"
              style={{ listStyle: 'none', margin: 0, padding: 0, ['--gap' as string]: '10px' }}
            >
              {shown.map((r) => (
                <li key={r.id} className="unit-row">
                  <Spot cat={r.item.model.category.slug} src={r.item.model.photoUrl} size={72} />
                  <span className="grow stack" style={{ ['--gap' as string]: '2px' }}>
                    <Link href={`/models/${r.item.model.slug}`} style={{ textDecoration: 'none' }}>
                      <strong className="title-s">{r.item.model.name}</strong>
                    </Link>
                    <span className="muted" style={{ fontSize: 13 }}>
                      Unit {r.item.assetTag} ·{' '}
                      {r.loan?.returnedAt
                        ? 'returned'
                        : r.loan
                          ? `due back ${formatShort(r.loan.dueAt, tz)}`
                          : `last checked as ${r.item.currentCondition.toLowerCase()}`}
                    </span>
                  </span>
                  {!r.loan && <GradeBadge grade={r.item.currentCondition} />}
                </li>
              ))}
            </ul>
            {booking.section === 'Upcoming' && (
              <>
                <div className="row">
                  <a className="button secondary" href={`/bookings/${booking.code}/calendar.ics`}>
                    <Icon name="calendar" /> Add to my calendar
                  </a>
                  <Link className="button secondary" href="/">
                    Browse more gear
                  </Link>
                  {user.id === booking.userId && (
                    <ActionForm action={cancelBookingAction}>
                      <input type="hidden" name="code" value={booking.code} />
                      <SubmitButton variant="danger" pendingText="Cancelling…">
                        Cancel booking
                      </SubmitButton>
                    </ActionForm>
                  )}
                </div>
                <p className="muted" style={{ fontSize: 13 }}>
                  Free cancellation until pickup. If you’re more than an hour late, the items may go
                  back on the shelf for others.
                </p>
              </>
            )}
          </div>
          <section className="pass" aria-labelledby="pass-h" style={{ flex: '1 1 340px' }}>
            <div className="pass-head">
              <h2 id="pass-h" className="display-m">
                Pickup pass
              </h2>
              <strong>{booking.code}</strong>
            </div>
            <div className="pass-body">
              <div
                className="pass-qr"
                role="img"
                aria-label={`QR code for booking ${booking.code}`}
                dangerouslySetInnerHTML={{ __html: qr }}
              />
              <dl className="facts">
                <div>
                  <dt>Name</dt>
                  <dd>{booking.user.name}</dd>
                </div>
                <div>
                  <dt>Items</dt>
                  <dd>{shown.length}</dd>
                </div>
                <div>
                  <dt>Pick up</dt>
                  <dd>{start}</dd>
                </div>
                <div>
                  <dt>Return by</dt>
                  <dd>{formatShort(booking.endsAt, tz)}</dd>
                </div>
              </dl>
              <hr />
              <span style={{ fontSize: 13, opacity: 0.75 }}>
                Media &amp; Imaging Lab · Cage A counter
              </span>
            </div>
          </section>
        </div>
      </main>
      <Tour viewer={{ role: user.role, name: user.name }} />
    </>
  );
}
