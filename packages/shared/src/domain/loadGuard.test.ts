import { describe, expect, it } from 'vitest';
import {
  busyRanges,
  guardedRules,
  type LoadGuard,
  loadGuardCloses,
  loadGuardHeadroomKw,
} from './loadGuard';

// A 5 kW home that draws 3 kW from 6 to 10 pm.
const guard: LoadGuard = {
  sanctionedLoadKw: 5,
  homePeakKw: 3,
  busyStartMinute: 18 * 60,
  busyEndMinute: 22 * 60,
};
const evenings = [{ dayOfWeek: 1, startMinute: 17 * 60, endMinute: 23 * 60 }];

describe('loadGuard', () => {
  it('closes the busy hours only when home + charger pass the sanctioned load', () => {
    expect(loadGuardHeadroomKw(guard, 3.3)).toBe(-1.3);
    expect(loadGuardCloses(guard, 3.3)).toBe(true);
    // A 580 W scooter socket fits: 3 + 0.58 < 5.
    expect(loadGuardHeadroomKw(guard, 0.58)).toBe(1.4);
    expect(loadGuardCloses(guard, 0.58)).toBe(false);
    expect(loadGuardCloses({ ...guard, homePeakKw: 2 }, 3)).toBe(false); // exactly at the limit
  });

  it('cuts the busy window out of every schedule window it overlaps', () => {
    expect(guardedRules(evenings, guard, 3.3)).toEqual([
      { dayOfWeek: 1, startMinute: 17 * 60, endMinute: 18 * 60 },
      { dayOfWeek: 1, startMinute: 22 * 60, endMinute: 23 * 60 },
    ]);
    expect(guardedRules(evenings, guard, 0.58)).toEqual(evenings);
    expect(guardedRules(evenings, null, 7.4)).toEqual(evenings);
  });

  it('handles a busy window that runs past midnight', () => {
    const night = { ...guard, busyStartMinute: 23 * 60, busyEndMinute: 60 };
    expect(busyRanges(night)).toEqual([
      [23 * 60, 24 * 60],
      [0, 60],
    ]);
    const allDay = [{ dayOfWeek: 2, startMinute: 0, endMinute: 24 * 60 }];
    expect(guardedRules(allDay, night, 3.3)).toEqual([
      { dayOfWeek: 2, startMinute: 60, endMinute: 23 * 60 },
    ]);
    // Ending at midnight is written as 0.
    expect(busyRanges({ ...guard, busyStartMinute: 20 * 60, busyEndMinute: 0 })).toEqual([
      [20 * 60, 24 * 60],
    ]);
  });
});
