import {
  boundingBox,
  type ChargerSearchQuery,
  type ChargerSummaryDto,
  haversineMeters,
  type PageMeta,
  type RatingSummaryDto,
  rankMatches,
} from '@ev-share/shared';
import type { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/prisma';
import { ratingSummaries } from '../trust/reviews.service';
import { type ChargerScores, chargerScores } from '../trust/scores.service';

/**
 * Upper bound on chargers read for one search. The bounding box keeps this small; if a dense
 * city ever exceeds it, results would be cut off, so it is logged as a scaling signal.
 */
export const MAX_CANDIDATES = 2000;

export const SUMMARY_SELECT = {
  id: true,
  title: true,
  locality: true,
  city: true,
  approxLatitude: true,
  approxLongitude: true,
  chargerType: true,
  powerKw: true,
  connectorTypes: true,
  pricingModel: true,
  priceAmount: true,
  bookingMode: true,
  verificationStatus: true,
  isDemo: true,
  images: { select: { url: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], take: 1 },
  host: { select: { hostProfile: { select: { displayName: true, verificationStatus: true } } } },
} satisfies Prisma.ChargerSelect;

export type SummaryRow = Prisma.ChargerGetPayload<{ select: typeof SUMMARY_SELECT }>;

/** An hour of charging at full charger power, so per-hour and per-kWh prices compare. */
export const estimatedHourlyCost = (row: {
  pricingModel: 'PER_HOUR' | 'PER_KWH';
  priceAmount: number;
  powerKw: number;
}) =>
  row.pricingModel === 'PER_HOUR' ? row.priceAmount : Math.round(row.priceAmount * row.powerKw);

export function toSummary(
  row: SummaryRow,
  distanceM: number | null,
  rating: RatingSummaryDto | null,
  scores: ChargerScores,
): ChargerSummaryDto {
  const powerKw = row.powerKw.toNumber();
  return {
    id: row.id,
    title: row.title,
    locality: row.locality,
    city: row.city,
    approxLatitude: row.approxLatitude.toNumber(),
    approxLongitude: row.approxLongitude.toNumber(),
    distanceKm: distanceM === null ? null : Math.round(distanceM / 100) / 10,
    chargerType: row.chargerType,
    powerKw,
    connectorTypes: row.connectorTypes,
    pricingModel: row.pricingModel,
    priceAmount: row.priceAmount,
    estimatedHourlyCostPaise: estimatedHourlyCost({ ...row, powerKw }),
    bookingMode: row.bookingMode,
    coverImageUrl: row.images[0]?.url ?? null,
    host: {
      displayName: row.host.hostProfile?.displayName ?? 'Host',
      verificationStatus: row.host.hostProfile?.verificationStatus ?? 'UNVERIFIED',
    },
    verificationStatus: row.verificationStatus,
    isDemo: row.isDemo,
    rating,
    reliability: scores.reliability,
    availability: scores.availability,
    match: null,
  };
}

/**
 * Published chargers around a point. Distances are measured to each charger's public,
 * approximate location: measuring to the exact one would let anyone pin a home down by
 * searching from a few places (ADR-12).
 */
export async function searchChargers(
  query: ChargerSearchQuery,
  now: Date,
): Promise<{ items: ChargerSummaryDto[]; meta: PageMeta; truncated: boolean }> {
  const center = { latitude: query.lat, longitude: query.lng };
  const radiusM = query.radiusKm * 1000;
  const box = boundingBox(center, radiusM);

  const rows = await prisma.charger.findMany({
    where: {
      status: 'ACTIVE',
      host: { status: 'ACTIVE' },
      // A charger with an open safety report is not offered until the team has looked at it.
      reports: { none: { category: 'SAFETY', status: { in: ['OPEN', 'UNDER_REVIEW'] } } },
      approxLatitude: { gte: box.minLatitude, lte: box.maxLatitude },
      approxLongitude: { gte: box.minLongitude, lte: box.maxLongitude },
      ...(query.connector && { connectorTypes: { has: query.connector } }),
      ...(query.chargerType && { chargerType: query.chargerType }),
      ...(query.minPowerKw !== undefined && { powerKw: { gte: query.minPowerKw } }),
      ...(query.pricingModel && { pricingModel: query.pricingModel }),
      ...(query.maxPrice !== undefined && { priceAmount: { lte: query.maxPrice } }),
    },
    select: SUMMARY_SELECT,
    take: MAX_CANDIDATES + 1,
  });
  const truncated = rows.length > MAX_CANDIDATES;

  const found = rows
    .slice(0, MAX_CANDIDATES)
    .map((row) => ({
      row,
      distanceM: haversineMeters(center, {
        latitude: row.approxLatitude.toNumber(),
        longitude: row.approxLongitude.toNumber(),
      }),
      hourlyCost: estimatedHourlyCost({ ...row, powerKw: row.powerKw.toNumber() }),
    }))
    .filter(({ distanceM }) => distanceM <= radiusM);

  // Best match needs every candidate scored before paging; the other sorts only the page.
  const best = query.sort === 'best';
  const allScores = best
    ? await chargerScores(
        found.map((c) => c.row.id),
        now,
      )
    : null;
  const ranks =
    allScores &&
    rankMatches(
      found.map((c) => ({
        id: c.row.id,
        distanceKm: c.distanceM / 1000,
        hourlyCostPaise: c.hourlyCost,
        powerKw: c.row.powerKw.toNumber(),
        ...allScores.get(c.row.id)!,
      })),
      query.preset,
      query.radiusKm,
    );

  found.sort((a, b) => {
    if (ranks) return ranks.get(a.row.id)!.rank - ranks.get(b.row.id)!.rank;
    if (query.sort === 'price') return a.hourlyCost - b.hourlyCost || a.distanceM - b.distanceM;
    return a.distanceM - b.distanceM || a.row.id.localeCompare(b.row.id);
  });

  const start = (query.page - 1) * query.limit;
  const page = found.slice(start, start + query.limit);
  const ids = page.map((c) => c.row.id);
  const [ratings, scores] = await Promise.all([
    ratingSummaries(ids),
    allScores ?? chargerScores(ids, now),
  ]);
  return {
    items: page.map(({ row, distanceM }) => ({
      ...toSummary(row, distanceM, ratings.get(row.id) ?? null, scores.get(row.id)!),
      match: ranks?.get(row.id) ?? null,
    })),
    meta: { page: query.page, limit: query.limit, total: found.length },
    truncated,
  };
}
