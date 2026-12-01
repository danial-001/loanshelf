import { describe, expect, it } from 'vitest';
import {
  assetTagPattern,
  assertReservationPolicy,
  assertKitPolicy,
  dayAvailability,
  nextWindowForKit,
  catalogueStatus,
  DAY,
  grades,
  nextWindow,
  overlaps,
  stateAfterReturn,
  validInterval,
} from '../../src/domain/booking';
const now = new Date('2026-12-01T05:00:00Z');
const window = (start: number, end: number) => ({
  startsAt: new Date(+now + start),
  endsAt: new Date(+now + end),
});
describe('half-open intervals', () => {
  it('allows adjacent bookings, rejects overlapping ones', () => {
    expect(overlaps(window(0, 4), window(4, 8))).toBe(false);
    expect(overlaps(window(0, 4), window(3, 8))).toBe(true);
    expect(overlaps(window(0, 10), window(2, 3))).toBe(true);
  });
  it.each([window(0, 0), window(2, 1), { startsAt: new Date('bad'), endsAt: now }])(
    'requires finite positive duration',
    (v) => expect(validInterval(v)).toBe(false),
  );
  it('finds a gap through overlapping, unsorted and adjacent occupied windows', () => {
    expect(nextWindow(now, 5, [window(9, 20), window(0, 4), window(3, 10)])).toEqual(
      window(20, 25),
    );
    expect(nextWindow(now, 4, [window(4, 8)])).toEqual(window(0, 4));
  });
  it('rejects invalid gap requests', () => expect(() => nextWindow(now, 0, [])).toThrow());
});
describe('reservation policy', () => {
  it('accepts the exact time, maximum length and horizon boundaries', () => {
    expect(() => assertReservationPolicy(window(0, 14 * DAY), now, 2)).not.toThrow();
    expect(() => assertReservationPolicy(window(60 * DAY, 61 * DAY), now, 0)).not.toThrow();
  });
  it.each([window(-1, DAY), window(0, 14 * DAY + 1), window(60 * DAY + 1, 61 * DAY)])(
    'rejects policy violations',
    (v) => expect(() => assertReservationPolicy(v, now, 0)).toThrow(),
  );
  it('enforces three active reservations', () =>
    expect(() => assertReservationPolicy(window(1, DAY), now, 3)).toThrowError(
      expect.objectContaining({ code: 'RESERVATION_LIMIT' }),
    ));
});
describe('catalogue and condition', () => {
  it.each([
    ['ACTIVE', false, [], 'Available'],
    ['ACTIVE', false, [window(1, 10)], 'Reserved soon'],
    ['ACTIVE', false, [window(-10, 0)], 'Available'],
    ['ACTIVE', true, [], 'Checked out'],
    ['MAINTENANCE', true, [], 'In maintenance'],
    ['RETIRED', true, [], 'Retired'],
  ] as const)('derives %s %s as %s', (state, open, bookings, expected) => {
    expect(catalogueStatus(state, open, [...bookings], now)).toBe(expected);
  });
  it('only damaged returns require maintenance', () => {
    for (const grade of grades)
      expect(stateAfterReturn(grade)).toBe(grade === 'DAMAGED' ? 'MAINTENANCE' : 'ACTIVE');
  });
  it.each(['LS-0001', 'LS-9999'])('accepts asset tag %s', (tag) =>
    expect(assetTagPattern.test(tag)).toBe(true),
  );
  it.each(['ls-0001', 'LS-123', 'LS-12345', 'LS-ABCD'])('rejects asset tag %s', (tag) =>
    expect(assetTagPattern.test(tag)).toBe(false),
  );
});

describe('kits', () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 5, h));
  const iv = (a: number, b: number) => ({ startsAt: at(a), endsAt: at(b) });
  it('finds the first window where every model has a free unit', () => {
    // Model A: one unit booked 10–14. Model B: two units booked 10–12 and 11–16.
    const result = nextWindowForKit(at(10), 2 * 3600000, [
      [[iv(10, 14)]],
      [[iv(10, 12)], [iv(11, 16)]],
    ]);
    expect(result).toEqual(iv(14, 16));
  });
  it('returns the requested window when everything is free', () => {
    expect(nextWindowForKit(at(9), 3600000, [[[]], [[]]])).toEqual(iv(9, 10));
  });
  it('throws when a model has no bookable unit', () => {
    expect(() => nextWindowForKit(at(9), 3600000, [[]])).toThrow();
  });
  it('enforces kit size and uniqueness', () => {
    expect(() => assertKitPolicy([])).toThrow();
    expect(() => assertKitPolicy(['a', 'a'])).toThrow();
    expect(() => assertKitPolicy(['a', 'b', 'c', 'd', 'e', 'f'])).toThrow();
    expect(() => assertKitPolicy(['a', 'b'])).not.toThrow();
  });
  it('labels a day free, some, booked or repair', () => {
    const day = iv(0, 24);
    const unit = (
      state: 'ACTIVE' | 'MAINTENANCE',
      bookings: { startsAt: Date; endsAt: Date }[] = [],
    ) => ({
      state,
      openLoan: false,
      bookings,
    });
    expect(dayAvailability([unit('ACTIVE'), unit('ACTIVE')], day)).toBe('free');
    expect(dayAvailability([unit('ACTIVE'), unit('ACTIVE', [iv(10, 12)])], day)).toBe('some');
    expect(dayAvailability([unit('ACTIVE', [iv(10, 12)])], day)).toBe('booked');
    expect(dayAvailability([unit('MAINTENANCE')], day)).toBe('repair');
    expect(dayAvailability([unit('ACTIVE'), unit('MAINTENANCE')], day)).toBe('some');
  });
});
