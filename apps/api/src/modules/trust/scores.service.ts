import {
  type AvailabilityDto,
  availabilityConfidence,
  computeReliability,
  RELIABILITY,
  type ReliabilityDto,
  type ReliabilityInput,
} from '@ev-share/shared';
import { prisma } from '../../lib/prisma';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ChargerScores {
  reliability: ReliabilityDto;
  availability: AvailabilityDto;
}

const emptyInput = (): ReliabilityInput => ({
  completed: 0,
  hostCancels: 0,
  hostLateCancels: 0,
  accessFailures: 0,
  expiredRequests: 0,
  ratingSum: 0,
  ratingCount: 0,
  faultReports: 0,
});

/**
 * Reliability and availability confidence for many chargers in five grouped queries. Computed
 * when asked instead of stored (ADR-24): the counts are small and always current, and there is
 * no recompute-on-event code to get wrong. Only host-attributable events count against a host:
 * a driver's no-show or cancellation never does (§11).
 */
export async function chargerScores(
  chargerIds: string[],
  now: Date,
): Promise<Map<string, ChargerScores>> {
  const ids = [...new Set(chargerIds)];
  if (ids.length === 0) return new Map();
  const since = new Date(now.getTime() - RELIABILITY.windowDays * DAY_MS);
  const faultSince = new Date(now.getTime() - RELIABILITY.faultWindowDays * DAY_MS);

  const [chargers, bookings, lastCompleted, ratings, reports] = await Promise.all([
    prisma.charger.findMany({
      where: { id: { in: ids } },
      select: { id: true, hostConfirmedAvailableAt: true, updatedAt: true },
    }),
    prisma.booking.groupBy({
      by: ['chargerId', 'status', 'cancelledBy', 'cancellationReason', 'isLateCancellation'],
      where: { chargerId: { in: ids }, startAt: { gte: since }, isDemo: false },
      _count: { _all: true },
    }),
    prisma.booking.groupBy({
      by: ['chargerId'],
      where: { chargerId: { in: ids }, status: 'COMPLETED' },
      _max: { completedAt: true },
    }),
    prisma.review.groupBy({
      by: ['chargerId'],
      where: { chargerId: { in: ids }, status: 'PUBLISHED' },
      _sum: { rating: true },
      _count: { _all: true },
    }),
    prisma.report.findMany({
      where: {
        chargerId: { in: ids },
        category: { in: ['CHARGER_FAULT', 'NOT_ACCESSIBLE_ON_ARRIVAL'] },
        createdAt: { gte: faultSince },
      },
      select: { chargerId: true, category: true, status: true, createdAt: true },
    }),
  ]);

  const inputs = new Map(ids.map((id) => [id, emptyInput()]));
  for (const row of bookings) {
    const input = inputs.get(row.chargerId);
    if (!input) continue;
    const n = row._count._all;
    if (row.status === 'COMPLETED') input.completed += n;
    else if (row.status === 'EXPIRED') input.expiredRequests += n;
    else if (row.status === 'CANCELLED' && row.cancellationReason === 'ACCESS_FAILURE') {
      input.accessFailures += n;
    } else if (row.status === 'CANCELLED' && row.cancelledBy === 'HOST') {
      if (row.isLateCancellation) input.hostLateCancels += n;
      else input.hostCancels += n;
    }
  }
  for (const row of ratings) {
    const input = inputs.get(row.chargerId);
    if (!input) continue;
    input.ratingSum = row._sum.rating ?? 0;
    input.ratingCount = row._count._all;
  }

  const issues = new Map<string, { open: Date | null; fault: Date | null }>();
  for (const report of reports) {
    if (!report.chargerId) continue;
    const entry = issues.get(report.chargerId) ?? { open: null, fault: null };
    const newer = (current: Date | null) =>
      current === null || report.createdAt > current ? report.createdAt : current;
    if (report.status !== 'DISMISSED') {
      entry.fault = newer(entry.fault);
      if (report.category === 'CHARGER_FAULT') {
        const input = inputs.get(report.chargerId);
        if (input) input.faultReports += 1;
      }
    }
    if (report.status === 'OPEN' || report.status === 'UNDER_REVIEW')
      entry.open = newer(entry.open);
    issues.set(report.chargerId, entry);
  }
  const completedAt = new Map(lastCompleted.map((row) => [row.chargerId, row._max.completedAt]));

  return new Map(
    chargers.map((charger) => {
      const issue = issues.get(charger.id);
      return [
        charger.id,
        {
          reliability: computeReliability(inputs.get(charger.id) ?? emptyInput()),
          availability: availabilityConfidence(
            {
              lastOpenIssueAt: issue?.open ?? null,
              hostConfirmedAt: charger.hostConfirmedAvailableAt,
              lastCompletedAt: completedAt.get(charger.id) ?? null,
              lastFaultAt: issue?.fault ?? null,
              listingUpdatedAt: charger.updatedAt,
            },
            now,
          ),
        },
      ];
    }),
  );
}
