import { DomainError } from './errors';
export const DAY = 86_400_000;
export type Interval = { startsAt: Date; endsAt: Date };
export type Grade = 'EXCELLENT' | 'GOOD' | 'FAIR' | 'DAMAGED';
export const grades = ['EXCELLENT', 'GOOD', 'FAIR', 'DAMAGED'] as const;
export const assetTagPattern = /^LS-\d{4}$/;
export function validInterval(window: Interval) {
  return (
    Number.isFinite(+window.startsAt) &&
    Number.isFinite(+window.endsAt) &&
    +window.endsAt > +window.startsAt
  );
}
export function overlaps(a: Interval, b: Interval) {
  return +a.startsAt < +b.endsAt && +b.startsAt < +a.endsAt;
}
export function assertReservationPolicy(window: Interval, now: Date, activeCount: number) {
  if (
    !validInterval(window) ||
    +window.startsAt < +now ||
    +window.endsAt - +window.startsAt > 14 * DAY ||
    +window.startsAt > +now + 60 * DAY
  ) {
    throw new DomainError(
      'INVALID_INPUT',
      'Pick a future window of up to 14 days, starting within 60 days.',
    );
  }
  if (activeCount >= 3) throw new DomainError('RESERVATION_LIMIT');
}
export function nextWindow(from: Date, duration: number, bookings: Interval[]): Interval {
  if (!Number.isFinite(+from) || duration <= 0 || !Number.isFinite(duration))
    throw new DomainError('INVALID_INPUT');
  let startsAt = new Date(from);
  for (const booking of [...bookings].sort((a, b) => +a.startsAt - +b.startsAt)) {
    if (overlaps({ startsAt, endsAt: new Date(+startsAt + duration) }, booking))
      startsAt = new Date(booking.endsAt);
  }
  return { startsAt, endsAt: new Date(+startsAt + duration) };
}
export type CatalogueStatus =
  'Available' | 'Reserved soon' | 'Checked out' | 'In maintenance' | 'Retired';
export function catalogueStatus(
  state: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED',
  openLoan: boolean,
  bookings: Interval[],
  now: Date,
): CatalogueStatus {
  if (state === 'RETIRED') return 'Retired';
  if (state === 'MAINTENANCE') return 'In maintenance';
  if (openLoan) return 'Checked out';
  return bookings.some((v) => +v.endsAt > +now) ? 'Reserved soon' : 'Available';
}
export function stateAfterReturn(grade: Grade) {
  return grade === 'DAMAGED' ? ('MAINTENANCE' as const) : ('ACTIVE' as const);
}
