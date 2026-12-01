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
  if (activeCount >= ACTIVE_BOOKING_LIMIT) throw new DomainError('RESERVATION_LIMIT');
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

// ---- Kits (ADR 008) ----
export const KIT_MAX_ITEMS = 5;
export const ACTIVE_BOOKING_LIMIT = 3;
export const conditionRank: Record<Grade, number> = { EXCELLENT: 0, GOOD: 1, FAIR: 2, DAMAGED: 3 };

/** True when a unit with these active bookings is free for the whole window. */
export function unitFree(bookings: Interval[], window: Interval) {
  return !bookings.some((b) => overlaps(b, window));
}

/**
 * Earliest window of `duration` starting at or after `from` in which every model has at
 * least one free unit. `models[m][u]` holds the active bookings of unit u of model m.
 * Candidate starts are `from` plus every booking end after it, so the search is exact.
 */
export function nextWindowForKit(from: Date, duration: number, models: Interval[][][]): Interval {
  if (!Number.isFinite(+from) || !(duration > 0) || !Number.isFinite(duration))
    throw new DomainError('INVALID_INPUT');
  if (models.length === 0 || models.some((units) => units.length === 0))
    throw new DomainError('ITEM_UNAVAILABLE');
  const candidates = new Set<number>([+from]);
  for (const units of models)
    for (const bookings of units)
      for (const b of bookings) if (+b.endsAt > +from) candidates.add(+b.endsAt);
  for (const start of [...candidates].sort((a, b) => a - b)) {
    const window = { startsAt: new Date(start), endsAt: new Date(start + duration) };
    if (models.every((units) => units.some((bookings) => unitFree(bookings, window))))
      return window;
  }
  // Unreachable: after the last booking end every unit is free.
  throw new DomainError('ITEM_UNAVAILABLE');
}

export type DayAvailability = 'free' | 'some' | 'booked' | 'repair';
/**
 * Status of a model for one day: every bookable unit free → free; some → some;
 * none free and every unit is in repair → repair; otherwise booked.
 */
export function dayAvailability(
  units: { state: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED'; openLoan: boolean; bookings: Interval[] }[],
  day: Interval,
): DayAvailability {
  const live = units.filter((u) => u.state !== 'RETIRED');
  const bookable = live.filter((u) => u.state === 'ACTIVE');
  if (bookable.length === 0) return live.length ? 'repair' : 'booked';
  const free = bookable.filter((u) => !u.openLoan && unitFree(u.bookings, day)).length;
  return free === bookable.length && bookable.length === live.length
    ? 'free'
    : free > 0
      ? 'some'
      : 'booked';
}

/** Kit policy on top of the per-window policy: 1–5 distinct models. */
export function assertKitPolicy(modelIds: string[]) {
  if (modelIds.length === 0 || modelIds.length > KIT_MAX_ITEMS)
    throw new DomainError('INVALID_INPUT', `A kit holds 1 to ${KIT_MAX_ITEMS} items.`);
  if (new Set(modelIds).size !== modelIds.length)
    throw new DomainError('INVALID_INPUT', 'Each item can be in your kit once.');
}
