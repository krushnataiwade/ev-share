import { addDaysToKey, dayOfWeekOfKey, zonedDateKey, zonedTimeToUtc } from '../time';

/** A half-open time range [start, end) in epoch milliseconds. */
export interface Interval {
  start: number;
  end: number;
}

export interface WeeklyRule {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

/** Sorts and joins overlapping or touching ranges (22:00–24:00 + 00:00–02:00 → one night). */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }
  return merged;
}

/** `base` with every `busy` range cut out. */
export function subtractIntervals(base: Interval[], busy: Interval[]): Interval[] {
  const cuts = mergeIntervals(busy);
  const result: Interval[] = [];
  for (const interval of mergeIntervals(base)) {
    let cursor = interval.start;
    for (const cut of cuts) {
      if (cut.end <= cursor || cut.start >= interval.end) continue;
      if (cut.start > cursor) result.push({ start: cursor, end: cut.start });
      cursor = Math.max(cursor, cut.end);
      if (cursor >= interval.end) break;
    }
    if (cursor < interval.end) result.push({ start: cursor, end: interval.end });
  }
  return result;
}

/** The weekly schedule as concrete time ranges within [from, to), in the charger's time zone. */
export function expandWeeklyRules(
  rules: WeeklyRule[],
  from: number,
  to: number,
  timeZone: string,
): Interval[] {
  const intervals: Interval[] = [];
  const lastKey = zonedDateKey(new Date(to), timeZone);
  // Start a day early so a window running past midnight into `from` is included.
  for (
    let key = addDaysToKey(zonedDateKey(new Date(from), timeZone), -1);
    key <= lastKey;
    key = addDaysToKey(key, 1)
  ) {
    const day = dayOfWeekOfKey(key);
    for (const rule of rules) {
      if (rule.dayOfWeek !== day) continue;
      const start = Math.max(zonedTimeToUtc(key, rule.startMinute, timeZone).getTime(), from);
      const end = Math.min(zonedTimeToUtc(key, rule.endMinute, timeZone).getTime(), to);
      if (end > start) intervals.push({ start, end });
    }
  }
  return mergeIntervals(intervals);
}

/** Bookable time: schedule windows within [from, to) minus blocks and active bookings. */
export function freeIntervals({
  rules,
  busy,
  from,
  to,
  timeZone,
}: {
  rules: WeeklyRule[];
  busy: Interval[];
  from: number;
  to: number;
  timeZone: string;
}): Interval[] {
  return subtractIntervals(expandWeeklyRules(rules, from, to, timeZone), busy);
}

/** Whether [start, end) fits entirely inside one free range. */
export function fitsWithin(free: Interval[], start: number, end: number): boolean {
  return free.some((interval) => interval.start <= start && end <= interval.end);
}
