import { bookings } from '@/server/services/bookings';
import { getCurrentUser } from '@/server/auth/current-user';
import { DomainError } from '@/domain/errors';

const stamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
/** RFC 5545 text escaping: backslash, semicolon and comma get a backslash; newlines become \n. */
const escape = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

/** One calendar event for the pickup, for the signed-in owner (or a manager). */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response('Sign in to download this booking.', { status: 401 });
  try {
    const b = await bookings.getByCode(user, (await params).code);
    const items = b.reservations
      .filter((r) => r.status !== 'CANCELLED')
      .map((r) => r.item.model.name);
    const body = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//LoanShelf//Booking//EN',
      'BEGIN:VEVENT',
      `UID:${b.id}@loanshelf`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(b.startsAt)}`,
      `DTEND:${stamp(b.endsAt)}`,
      `SUMMARY:${escape(`LoanShelf ${b.code}: ${items.join(', ')}`)}`,
      `DESCRIPTION:${escape(`Collect from the Cage A counter with your student card. Pass ${b.code}.`)}`,
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
    return new Response(body, {
      headers: {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': `attachment; filename="${b.code}.ics"`,
        'cache-control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof DomainError) return new Response('Not found.', { status: 404 });
    throw error;
  }
}
