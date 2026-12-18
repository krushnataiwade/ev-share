import { describe, expect, it } from 'vitest';
import {
  addDaysToKey,
  ceilToSlot,
  dayOfWeekOfKey,
  formatInstant,
  formatTimeRange,
  zonedDateKey,
  zonedParts,
  zonedTimeToUtc,
} from './time';

const IST = 'Asia/Kolkata';

describe('time zone helpers', () => {
  it('reads the local date and time in India (UTC+5:30)', () => {
    // 2026-12-21 20:00 UTC is Tuesday 22 Dec, 01:30 in India.
    expect(zonedParts(new Date('2026-12-21T20:00:00Z'), IST)).toEqual({
      year: 2026,
      month: 12,
      day: 22,
      dayOfWeek: 2,
      minuteOfDay: 90,
    });
    expect(zonedDateKey(new Date('2026-12-21T18:29:00Z'), IST)).toBe('2026-12-21');
    expect(zonedDateKey(new Date('2026-12-21T18:30:00Z'), IST)).toBe('2026-12-22');
  });

  it('turns a local wall-clock time back into an instant, midnight at day end included', () => {
    expect(zonedTimeToUtc('2026-12-21', 18 * 60, IST).toISOString()).toBe(
      '2026-12-21T12:30:00.000Z',
    );
    expect(zonedTimeToUtc('2026-12-21', 1440, IST).toISOString()).toBe('2026-12-21T18:30:00.000Z');
  });

  it('handles daylight saving zones', () => {
    // London switches to BST on 29 March 2026: 01:00 → 02:00.
    expect(zonedTimeToUtc('2026-03-29', 3 * 60, 'Europe/London').toISOString()).toBe(
      '2026-03-29T02:00:00.000Z',
    );
    expect(zonedTimeToUtc('2026-03-28', 3 * 60, 'Europe/London').toISOString()).toBe(
      '2026-03-28T03:00:00.000Z',
    );
  });

  it('does date arithmetic on YYYY-MM-DD keys', () => {
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayOfWeekOfKey('2026-12-20')).toBe(0);
  });
});

describe('formatTimeRange and ceilToSlot', () => {
  it('formats a single instant in the given time zone', () => {
    expect(formatInstant(new Date('2026-12-21T12:30:00Z'), IST)).toBe('Mon, 21 Dec, 6:00 pm');
    expect(formatInstant(new Date('2026-12-21T18:30:00Z'), IST)).toBe('Tue, 22 Dec, 12:00 am');
  });

  it('formats a booking in the charger time zone', () => {
    expect(
      formatTimeRange(new Date('2026-12-21T12:30:00Z'), new Date('2026-12-21T14:00:00Z'), IST),
    ).toBe('Mon, 21 Dec, 6:00 pm – 7:30 pm');
    expect(
      formatTimeRange(new Date('2026-12-21T16:30:00Z'), new Date('2026-12-21T18:30:00Z'), IST),
    ).toBe('Mon, 21 Dec, 10:00 pm – 12:00 am');
    expect(
      formatTimeRange(new Date('2026-12-21T17:30:00Z'), new Date('2026-12-21T19:30:00Z'), IST),
    ).toBe('Mon, 21 Dec, 11:00 pm – Tue, 22 Dec, 1:00 am');
  });

  it('rounds up to the next 30-minute mark in local time', () => {
    const ceil = (iso: string) => ceilToSlot(new Date(iso), IST, 30).toISOString();
    expect(ceil('2026-12-21T12:30:00Z')).toBe('2026-12-21T12:30:00.000Z');
    expect(ceil('2026-12-21T12:30:00.001Z')).toBe('2026-12-21T13:00:00.000Z');
    expect(ceil('2026-12-21T12:41:00Z')).toBe('2026-12-21T13:00:00.000Z');
    // Nepal is UTC+5:45: its grid is not the UTC grid.
    expect(ceilToSlot(new Date('2026-12-21T12:00:00Z'), 'Asia/Kathmandu', 30).toISOString()).toBe(
      '2026-12-21T12:15:00.000Z',
    );
  });
});
