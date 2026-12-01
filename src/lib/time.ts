import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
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
