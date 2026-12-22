import type { WeeklyRule } from './booking/slots';
import { DAY_MINUTES } from './time';

/**
 * Load Guard: many Indian homes have a low sanctioned load (3–5 kW). During the hours the home
 * itself uses a lot (AC, geyser, cooking), a charger on top can trip the MCB. The host says
 * how much the home draws in those hours; when home + charger would pass the sanctioned load,
 * those hours are taken out of the bookable schedule every day.
 */
export interface LoadGuard {
  /** From the electricity bill, in kW. */
  sanctionedLoadKw: number;
  /** What the home itself draws during its busy hours, in kW. */
  homePeakKw: number;
  /** The daily busy window in local minutes. Ends before it starts = runs past midnight. */
  busyStartMinute: number;
  busyEndMinute: number;
}

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** kW still free during the busy hours with the charger on (negative: it would overload). */
export function loadGuardHeadroomKw(guard: LoadGuard, chargerKw: number): number {
  return oneDecimal(guard.sanctionedLoadKw - guard.homePeakKw - chargerKw);
}

/** True when home + charger would pass the sanctioned load, so the busy hours are closed. */
export function loadGuardCloses(guard: LoadGuard, chargerKw: number): boolean {
  return loadGuardHeadroomKw(guard, chargerKw) < 0;
}

/** The busy window as same-day minute ranges: an overnight window becomes two. */
export function busyRanges(guard: LoadGuard): [number, number][] {
  const { busyStartMinute: start, busyEndMinute: end } = guard;
  const ranges: [number, number][] =
    start < end
      ? [[start, end]]
      : [
          [start, DAY_MINUTES],
          [0, end],
        ];
  return ranges.filter(([from, to]) => to > from);
}

/** The weekly schedule with the busy hours cut out, when the guard closes them. */
export function guardedRules(
  rules: readonly WeeklyRule[],
  guard: LoadGuard | null,
  chargerKw: number,
): WeeklyRule[] {
  if (!guard || !loadGuardCloses(guard, chargerKw)) return [...rules];
  const cuts = busyRanges(guard);
  return rules.flatMap((rule) => {
    let pieces: [number, number][] = [[rule.startMinute, rule.endMinute]];
    for (const [cutStart, cutEnd] of cuts) {
      pieces = pieces.flatMap(([start, end]): [number, number][] => {
        if (cutEnd <= start || cutStart >= end) return [[start, end]];
        const kept: [number, number][] = [];
        if (cutStart > start) kept.push([start, cutStart]);
        if (cutEnd < end) kept.push([cutEnd, end]);
        return kept;
      });
    }
    return pieces.map(([startMinute, endMinute]) => ({
      dayOfWeek: rule.dayOfWeek,
      startMinute,
      endMinute,
    }));
  });
}
