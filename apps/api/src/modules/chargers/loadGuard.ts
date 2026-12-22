import {
  type LoadGuard,
  type LoadGuardDto,
  loadGuardCloses,
  loadGuardHeadroomKw,
} from '@ev-share/shared';
import type { Prisma } from '../../generated/prisma/client';

type Decimal = Prisma.Decimal;

/** The four Load Guard columns of a charger row (all set, or none: a database check). */
export interface LoadGuardColumns {
  sanctionedLoadKw: Decimal | null;
  homePeakKw: Decimal | null;
  busyStartMinute: number | null;
  busyEndMinute: number | null;
}

export function loadGuardOf(row: LoadGuardColumns): LoadGuard | null {
  if (
    row.sanctionedLoadKw === null ||
    row.homePeakKw === null ||
    row.busyStartMinute === null ||
    row.busyEndMinute === null
  ) {
    return null;
  }
  return {
    sanctionedLoadKw: row.sanctionedLoadKw.toNumber(),
    homePeakKw: row.homePeakKw.toNumber(),
    busyStartMinute: row.busyStartMinute,
    busyEndMinute: row.busyEndMinute,
  };
}

export function toLoadGuardDto(guard: LoadGuard | null, chargerKw: number): LoadGuardDto | null {
  if (!guard) return null;
  return {
    ...guard,
    closes: loadGuardCloses(guard, chargerKw),
    headroomKw: loadGuardHeadroomKw(guard, chargerKw),
  };
}

/** The columns to write: the guard's values, or all null to turn it off. */
export const loadGuardColumns = (guard: LoadGuard | null) => ({
  sanctionedLoadKw: guard?.sanctionedLoadKw ?? null,
  homePeakKw: guard?.homePeakKw ?? null,
  busyStartMinute: guard?.busyStartMinute ?? null,
  busyEndMinute: guard?.busyEndMinute ?? null,
});
