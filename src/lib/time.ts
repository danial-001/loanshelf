import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import { overlaps, type Interval } from '@/domain/booking';
const localSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/);
export function labLocalToUtc(value: string, timeZone: string) {
  const local = Temporal.PlainDateTime.from(localSchema.parse(value));
  // Reject nonexistent/ambiguous clock times rather than silently moving a booking.
  return new Date(local.toZonedDateTime(timeZone, { disambiguation: 'reject' }).epochMilliseconds);
}
export function labDayBounds(now: Date, timeZone: string) {
  const day = Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(timeZone).startOfDay();
  return {
    startsAt: new Date(day.epochMilliseconds),
    endsAt: new Date(day.add({ days: 1 }).epochMilliseconds),
  };
}
export function formatLab(date: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(date));
}
export function localInput(date: Date, timeZone: string) {
  return Temporal.Instant.from(date.toISOString())
    .toZonedDateTimeISO(timeZone)
    .toPlainDateTime()
    .toString({ smallestUnit: 'minute' });
}
export function availabilityDays(bookings: Interval[], now: Date, timeZone: string) {
  const first = Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(timeZone).startOfDay();
  return Array.from({ length: 14 }, (_, offset) => {
    const day = first.add({ days: offset });
    const next = day.add({ days: 1 });
    return {
      date: day.toPlainDate().toString(),
      label: String(day.day).padStart(2, '0'),
      booked: bookings.some((booking) =>
        overlaps(booking, {
          startsAt: new Date(day.epochMilliseconds),
          endsAt: new Date(next.epochMilliseconds),
        }),
      ),
    };
  });
}

/** The coming weekend in lab time: Friday 10:00 → Sunday 18:00 (next week once Friday 10:00 has passed). */
export function defaultWeekend(now: Date, timeZone: string) {
  const zoned = Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(timeZone);
  let friday = zoned.startOfDay().add({ days: (5 - zoned.dayOfWeek + 7) % 7 });
  let start = friday.add({ hours: 10 });
  if (Temporal.ZonedDateTime.compare(start, zoned) <= 0) {
    friday = friday.add({ days: 7 });
    start = friday.add({ hours: 10 });
  }
  const end = friday.add({ days: 2, hours: 18 });
  return { startsAt: new Date(start.epochMilliseconds), endsAt: new Date(end.epochMilliseconds) };
}

/** `count` consecutive lab-local days starting with the day that contains `from`. */
export function labDays(from: Date, count: number, timeZone: string) {
  const first = Temporal.Instant.from(from.toISOString()).toZonedDateTimeISO(timeZone).startOfDay();
  return Array.from({ length: count }, (_, i) => {
    const day = first.add({ days: i });
    return {
      label: day.toLocaleString('en-GB', { weekday: 'short' }),
      date: day.toPlainDate().toString(),
      startsAt: new Date(day.epochMilliseconds),
      endsAt: new Date(day.add({ days: 1 }).epochMilliseconds),
    };
  });
}

/** "Fri 5 Dec, 10:00" in lab time. */
export function formatShort(date: Date | string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(date));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}, ${get('hour')}:${get('minute')}`;
}

/** "2 days 8 hours" */
export function formatDuration(ms: number) {
  const hours = Math.round(ms / 3600000);
  const days = Math.floor(hours / 24),
    rest = hours % 24;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(days, 'day'), part(rest, 'hour')].filter(Boolean).join(' ') || 'under an hour';
}
