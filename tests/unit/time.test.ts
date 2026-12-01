import { describe, expect, it } from 'vitest';
import { labDayBounds, labLocalToUtc, localInput, formatLab } from '../../src/lib/time';
describe('lab time zone', () => {
  it('converts lab-local pickup to UTC and back', () => {
    const date = labLocalToUtc('2026-12-01T10:00', 'Asia/Karachi');
    expect(date.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(localInput(date, 'Asia/Karachi')).toBe('2026-12-01T10:00');
    expect(formatLab(date, 'Asia/Karachi')).toContain('10:00');
  });
  it('uses local midnight for desk boundaries', () => {
    const day = labDayBounds(new Date('2026-12-01T20:00:00Z'), 'Asia/Karachi');
    expect(day.startsAt.toISOString()).toBe('2026-12-01T19:00:00.000Z');
    expect(day.endsAt.toISOString()).toBe('2026-12-02T19:00:00.000Z');
  });
  it('supports 23-hour DST days', () => {
    const day = labDayBounds(new Date('2026-03-08T12:00:00Z'), 'America/New_York');
    expect(+day.endsAt - +day.startsAt).toBe(23 * 3600000);
  });
  it.each(['2026-03-08T02:30', '2026-11-01T01:30'])(
    'rejects ambiguous/nonexistent local clock time %s',
    (time) => expect(() => labLocalToUtc(time, 'America/New_York')).toThrow(),
  );
});
