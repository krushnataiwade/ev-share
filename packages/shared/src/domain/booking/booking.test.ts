import { describe, expect, it } from 'vitest';
import { BOOKING_STATUSES, type BookingStatus } from '../../constants/domain';
import {
  bookingTimeProblems,
  DEFAULT_BOOKING_POLICY as policy,
  dueTransition,
  estimateBookingAmount,
  hostRespondBy,
  isLateCancellation,
  noShowRestrictionEnds,
} from './policy';
import {
  expandWeeklyRules,
  fitsWithin,
  freeIntervals,
  mergeIntervals,
  subtractIntervals,
} from './slots';
import {
  ACTIVE_BOOKING_STATUSES,
  BOOKING_TRANSITIONS,
  canTransition,
  holdsSlot,
  isTerminal,
} from './stateMachine';

const at = (iso: string) => new Date(iso);
const ms = (iso: string) => Date.parse(iso);
const iso = (intervals: { start: number; end: number }[]) =>
  intervals.map(({ start, end }) => [new Date(start).toISOString(), new Date(end).toISOString()]);
const IST = 'Asia/Kolkata';
const minutes = (n: number) => n * 60_000;

describe('booking state machine', () => {
  it('allows exactly the transitions of PROJECT_CONTEXT §8.1', () => {
    const allowed = BOOKING_STATUSES.flatMap((from) =>
      BOOKING_STATUSES.filter((to) => canTransition(from, to)).map((to) => `${from}→${to}`),
    );
    expect(allowed).toEqual([
      'PENDING→CONFIRMED',
      'PENDING→CANCELLED',
      'PENDING→REJECTED',
      'PENDING→EXPIRED',
      'CONFIRMED→CHECKED_IN',
      'CONFIRMED→CANCELLED',
      'CONFIRMED→NO_SHOW',
      'CHECKED_IN→COMPLETED',
    ]);
  });

  it('has five terminal states and three that hold the slot', () => {
    expect(BOOKING_STATUSES.filter(isTerminal)).toEqual([
      'COMPLETED',
      'CANCELLED',
      'REJECTED',
      'EXPIRED',
      'NO_SHOW',
    ]);
    expect(BOOKING_STATUSES.filter(holdsSlot)).toEqual([...ACTIVE_BOOKING_STATUSES]);
    for (const status of Object.keys(BOOKING_TRANSITIONS) as BookingStatus[]) {
      expect(canTransition(status, status)).toBe(false);
    }
  });
});

describe('booking policy', () => {
  it('gives hosts 12 hours to answer, but never later than 30 minutes before the start', () => {
    const created = at('2026-12-20T04:00:00Z');
    expect(hostRespondBy(created, at('2026-12-22T12:30:00Z'), policy).toISOString()).toBe(
      '2026-12-20T16:00:00.000Z',
    );
    expect(hostRespondBy(created, at('2026-12-20T06:00:00Z'), policy).toISOString()).toBe(
      '2026-12-20T05:30:00.000Z',
    );
  });

  it('calls a cancellation late when it comes less than 2 hours before the start', () => {
    const start = at('2026-12-20T12:30:00Z');
    expect(isLateCancellation(at('2026-12-20T10:30:00Z'), start, policy)).toBe(false);
    expect(isLateCancellation(at('2026-12-20T10:30:01Z'), start, policy)).toBe(true);
  });

  it('knows which transition time causes', () => {
    const booking = {
      startAt: at('2026-12-20T12:30:00Z'),
      endAt: at('2026-12-20T14:30:00Z'),
      hostRespondBy: at('2026-12-20T12:00:00Z'),
    };
    const due = (status: BookingStatus, now: string) =>
      dueTransition({ ...booking, status }, at(now), policy);

    expect(due('PENDING', '2026-12-20T11:59:59Z')).toBeNull();
    expect(due('PENDING', '2026-12-20T12:00:00Z')).toBe('EXPIRED');
    expect(due('CONFIRMED', '2026-12-20T12:45:00Z')).toBeNull();
    expect(due('CONFIRMED', '2026-12-20T12:45:01Z')).toBe('NO_SHOW');
    expect(due('CHECKED_IN', '2026-12-20T14:29:59Z')).toBeNull();
    expect(due('CHECKED_IN', '2026-12-20T14:30:00Z')).toBe('COMPLETED');
    expect(due('COMPLETED', '2027-01-01T00:00:00Z')).toBeNull();
  });

  it('restricts a user for 14 days after a second no-show within 30 days', () => {
    const now = at('2026-12-20T00:00:00Z');
    expect(noShowRestrictionEnds([at('2026-12-18T00:00:00Z')], now, policy)).toBeNull();
    expect(
      noShowRestrictionEnds([at('2026-12-18T00:00:00Z'), at('2026-11-25T00:00:00Z')], now, policy),
    ).toEqual(at('2027-01-01T00:00:00Z'));
    // 31 days apart: no pattern.
    expect(
      noShowRestrictionEnds([at('2026-11-17T00:00:00Z'), at('2026-12-18T00:00:00Z')], now, policy),
    ).toBeNull();
    // The restriction has run out.
    expect(
      noShowRestrictionEnds([at('2026-11-01T00:00:00Z'), at('2026-11-05T00:00:00Z')], now, policy),
    ).toBeNull();
  });

  it('checks the slot grid in local time, the length limits, lead time and the 30-day horizon', () => {
    const now = at('2026-12-20T06:00:00Z'); // 11:30 in India
    const check = (startAt: string, endAt: string) =>
      bookingTimeProblems({
        startAt: at(startAt),
        endAt: at(endAt),
        now,
        timeZone: IST,
        minBookingMinutes: 60,
        maxBookingMinutes: 120,
        policy,
      });

    expect(check('2026-12-20T12:30:00Z', '2026-12-20T14:00:00Z')).toEqual([]);
    expect(check('2026-12-20T12:15:00Z', '2026-12-20T13:20:00Z')).toEqual([
      { path: 'startAt', message: 'Start on a 30-minute mark' },
      { path: 'endAt', message: 'End on a 30-minute mark' },
    ]);
    expect(check('2026-12-20T06:00:00Z', '2026-12-20T06:30:00Z')).toEqual([
      { path: 'startAt', message: 'Book at least 30 minutes ahead' },
      { path: 'endAt', message: 'This charger takes bookings of at least 60 minutes' },
    ]);
    expect(check('2027-01-20T06:30:00Z', '2027-01-20T09:30:00Z')).toEqual([
      { path: 'startAt', message: 'Book at most 30 days ahead' },
      { path: 'endAt', message: 'This charger takes bookings of at most 2 hours' },
    ]);
  });

  it('prices per-hour bookings by time and per-kWh ones at full power as an upper bound', () => {
    const base = { priceAmount: 9000, minutes: 90, chargerPowerKw: 7.4 };
    expect(estimateBookingAmount({ ...base, pricingModel: 'PER_HOUR' })).toBe(13500);
    expect(estimateBookingAmount({ ...base, priceAmount: 1500, pricingModel: 'PER_KWH' })).toBe(
      16650,
    );
    expect(
      estimateBookingAmount({
        ...base,
        priceAmount: 1500,
        pricingModel: 'PER_KWH',
        vehicleMaxKw: 3.3,
      }),
    ).toBe(7425);
  });
});

describe('free slots', () => {
  it('merges touching ranges and cuts busy ones out', () => {
    expect(
      mergeIntervals([
        { start: 30, end: 40 },
        { start: 0, end: 10 },
        { start: 10, end: 20 },
        { start: 5, end: 5 },
      ]),
    ).toEqual([
      { start: 0, end: 20 },
      { start: 30, end: 40 },
    ]);
    expect(
      subtractIntervals(
        [{ start: 0, end: 100 }],
        [
          { start: 10, end: 20 },
          { start: 15, end: 30 },
          { start: 90, end: 120 },
          { start: -5, end: 2 },
        ],
      ),
    ).toEqual([
      { start: 2, end: 10 },
      { start: 30, end: 90 },
    ]);
  });

  it('expands the weekly schedule in the charger time zone and joins windows across midnight', () => {
    // Sunday 20 Dec 2026 in India. Monday 18:00–24:00 and Tuesday 00:00–02:00 form one night.
    const rules = [
      { dayOfWeek: 1, startMinute: 18 * 60, endMinute: 1440 },
      { dayOfWeek: 2, startMinute: 0, endMinute: 120 },
      { dayOfWeek: 0, startMinute: 600, endMinute: 660 },
    ];
    const windows = expandWeeklyRules(
      rules,
      ms('2026-12-20T00:00:00Z'),
      ms('2026-12-22T00:00:00Z'),
      IST,
    );
    expect(iso(windows)).toEqual([
      ['2026-12-20T04:30:00.000Z', '2026-12-20T05:30:00.000Z'],
      ['2026-12-21T12:30:00.000Z', '2026-12-21T20:30:00.000Z'],
    ]);
  });

  it('clips windows to the range, including a night that started before it', () => {
    const rules = [{ dayOfWeek: 1, startMinute: 22 * 60, endMinute: 1440 }];
    const windows = expandWeeklyRules(
      [...rules, { dayOfWeek: 2, startMinute: 0, endMinute: 120 }],
      ms('2026-12-21T18:45:00Z'), // Tue 00:15 in India
      ms('2026-12-21T19:45:00Z'),
      IST,
    );
    expect(iso(windows)).toEqual([['2026-12-21T18:45:00.000Z', '2026-12-21T19:45:00.000Z']]);
  });

  it('leaves out blocks and bookings, and checks that a slot fits', () => {
    const free = freeIntervals({
      rules: [{ dayOfWeek: 1, startMinute: 18 * 60, endMinute: 22 * 60 }],
      busy: [
        { start: ms('2026-12-21T13:30:00Z'), end: ms('2026-12-21T14:30:00Z') },
        { start: ms('2026-12-21T16:00:00Z'), end: ms('2026-12-21T17:00:00Z') },
      ],
      from: ms('2026-12-21T00:00:00Z'),
      to: ms('2026-12-22T00:00:00Z'),
      timeZone: IST,
    });
    expect(iso(free)).toEqual([
      ['2026-12-21T12:30:00.000Z', '2026-12-21T13:30:00.000Z'],
      ['2026-12-21T14:30:00.000Z', '2026-12-21T16:00:00.000Z'],
    ]);
    const start = ms('2026-12-21T14:30:00Z');
    expect(fitsWithin(free, start, start + minutes(90))).toBe(true);
    expect(fitsWithin(free, start, start + minutes(120))).toBe(false);
  });
});
