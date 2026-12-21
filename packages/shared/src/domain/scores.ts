/**
 * Transparent, rule-based scores (PROJECT_CONTEXT §10–12). Pure functions: the API counts the
 * events, these turn the counts into numbers the UI can explain line by line. Never "AI".
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/* ------------------------------------------------------------------ reliability (§11) --- */

/** Host-attributable events over the last 180 days, plus published ratings and fault reports. */
export interface ReliabilityInput {
  completed: number;
  hostCancels: number;
  hostLateCancels: number;
  accessFailures: number;
  expiredRequests: number;
  ratingSum: number;
  ratingCount: number;
  /** CHARGER_FAULT reports in the last 90 days that were not dismissed. */
  faultReports: number;
}

export type ReliabilityFactorKey = 'fulfilment' | 'rating' | 'faultFree';
export type ReliabilityDisplay = 'NEW' | 'LIMITED' | 'RATED';
export type ReliabilityBand = 'Excellent' | 'Good' | 'Fair' | 'Needs attention';

export interface ScoreFactor<K extends string> {
  key: K;
  label: string;
  /** The factor's own value, 0–1. */
  value: number;
  /** Its share of the total (weights sum to 1). */
  weight: number;
  /** value × weight × 100: what it adds to the score. */
  points: number;
  /** In plain words, with the real numbers. */
  detail: string;
}

export interface ReliabilityDto {
  /** 0–100, or null while there is not enough data ("New"). */
  score: number | null;
  display: ReliabilityDisplay;
  band: ReliabilityBand | null;
  /** Completed bookings plus host-attributable failures. */
  sampleSize: number;
  completed: number;
  factors: ScoreFactor<ReliabilityFactorKey>[];
}

export const RELIABILITY = {
  windowDays: 180,
  faultWindowDays: 90,
  fulfilmentPrior: 0.8,
  fulfilmentPriorWeight: 5,
  ratingPrior: 3.5,
  ratingPriorWeight: 3,
  weights: { fulfilment: 0.5, rating: 0.3, faultFree: 0.2 },
} as const;

export function reliabilityBand(score: number): ReliabilityBand {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Good';
  if (score >= 50) return 'Fair';
  return 'Needs attention';
}

export function computeReliability(input: ReliabilityInput): ReliabilityDto {
  const failures =
    input.hostCancels + input.hostLateCancels + input.accessFailures + input.expiredRequests;
  const sampleSize = input.completed + failures;
  const weighted =
    input.completed +
    input.hostCancels +
    1.5 * input.hostLateCancels +
    2 * input.accessFailures +
    0.5 * input.expiredRequests;
  const observed = weighted > 0 ? input.completed / weighted : RELIABILITY.fulfilmentPrior;
  const { fulfilmentPrior: p, fulfilmentPriorWeight: k } = RELIABILITY;
  const fulfilment = (sampleSize * observed + k * p) / (sampleSize + k);

  const parts: Omit<ScoreFactor<ReliabilityFactorKey>, 'weight' | 'points'>[] = [
    {
      key: 'fulfilment',
      label: 'Bookings honoured',
      value: fulfilment,
      detail:
        sampleSize === 0
          ? 'No bookings yet, so a starting value of 80% is used.'
          : `${input.completed} completed, ${failures} cancelled or missed by the host; ` +
            `blended with a starting value of 80% while data is thin.`,
    },
  ];
  if (input.ratingCount > 0) {
    const { ratingPrior: rp, ratingPriorWeight: rk } = RELIABILITY;
    const bayes = (input.ratingSum + rk * rp) / (input.ratingCount + rk);
    parts.push({
      key: 'rating',
      label: 'Ratings',
      value: (bayes - 1) / 4,
      detail: `${round(input.ratingSum / input.ratingCount, 1)}★ from ${input.ratingCount} review${
        input.ratingCount === 1 ? '' : 's'
      }, blended with 3.5★ so a few reviews cannot swing it.`,
    });
  }
  parts.push({
    key: 'faultFree',
    label: 'No fault reports',
    value: Math.max(0, 1 - 0.25 * input.faultReports),
    detail:
      input.faultReports === 0
        ? 'No fault reports in the last 90 days.'
        : `${input.faultReports} fault report${input.faultReports === 1 ? '' : 's'} in the last 90 days (−25% each).`,
  });

  // A missing factor (no ratings yet) is dropped and the others share its weight.
  const total = parts.reduce((sum, f) => sum + RELIABILITY.weights[f.key], 0);
  const factors = parts.map((f) => {
    const weight = RELIABILITY.weights[f.key] / total;
    return {
      ...f,
      value: round(f.value),
      weight: round(weight),
      points: round(f.value * weight * 100, 1),
    };
  });
  const raw = Math.round(
    parts.reduce((sum, f) => sum + (f.value * RELIABILITY.weights[f.key]) / total, 0) * 100,
  );

  const display: ReliabilityDisplay =
    sampleSize < 3 ? 'NEW' : sampleSize < 10 ? 'LIMITED' : 'RATED';
  return {
    score: display === 'NEW' ? null : raw,
    display,
    band: display === 'RATED' ? reliabilityBand(raw) : null,
    sampleSize,
    completed: input.completed,
    factors,
  };
}

/* ---------------------------------------------------------- availability confidence (§12) --- */

export const AVAILABILITY_LEVELS = [
  'ISSUE_REPORTED',
  'HOST_CONFIRMED',
  'RECENTLY_USED',
  'SCHEDULED_ONLY',
  'NOT_RECENTLY_CONFIRMED',
] as const;
export type AvailabilityLevel = (typeof AVAILABILITY_LEVELS)[number];

export interface AvailabilityInput {
  /** Newest open CHARGER_FAULT or NOT_ACCESSIBLE_ON_ARRIVAL report. */
  lastOpenIssueAt: Date | null;
  hostConfirmedAt: Date | null;
  lastCompletedAt: Date | null;
  /** Newest fault report of any status (used to discount "recently used"). */
  lastFaultAt: Date | null;
  /** When the listing or its schedule last changed. */
  listingUpdatedAt: Date;
}

export interface AvailabilityDto {
  level: AvailabilityLevel;
  label: string;
}

/** `GET /chargers/:id/scores`. */
export interface ChargerScoresDto {
  reliability: ReliabilityDto;
  availability: AvailabilityDto;
}

/** "3 h ago", "2 days ago". */
export function ago(then: Date, now: Date): string {
  const ms = Math.max(0, now.getTime() - then.getTime());
  if (ms < HOUR_MS) return 'less than an hour ago';
  if (ms < DAY_MS) return `${Math.floor(ms / HOUR_MS)} h ago`;
  const days = Math.floor(ms / DAY_MS);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

export function availabilityConfidence(input: AvailabilityInput, now: Date): AvailabilityDto {
  const within = (date: Date | null, ms: number): date is Date =>
    date !== null && now.getTime() - date.getTime() <= ms;
  if (within(input.lastOpenIssueAt, 14 * DAY_MS)) {
    return { level: 'ISSUE_REPORTED', label: 'Issue reported recently' };
  }
  if (within(input.hostConfirmedAt, DAY_MS)) {
    return {
      level: 'HOST_CONFIRMED',
      label: `Host confirmed availability ${ago(input.hostConfirmedAt, now)}`,
    };
  }
  if (
    within(input.lastCompletedAt, 7 * DAY_MS) &&
    !(input.lastFaultAt && input.lastFaultAt > input.lastCompletedAt)
  ) {
    return {
      level: 'RECENTLY_USED',
      label: `Used successfully ${ago(input.lastCompletedAt, now)}`,
    };
  }
  const touched = [input.listingUpdatedAt, input.hostConfirmedAt].filter(
    (d): d is Date => d !== null,
  );
  if (touched.some((d) => within(d, 30 * DAY_MS))) {
    return { level: 'SCHEDULED_ONLY', label: 'Scheduled availability (not recently confirmed)' };
  }
  return { level: 'NOT_RECENTLY_CONFIRMED', label: 'Availability not confirmed in 30+ days' };
}

/* ------------------------------------------------------------------ match engine (§10) --- */

export const MATCH_PRESETS = [
  'BALANCED',
  'CHEAPEST',
  'FASTEST',
  'CLOSEST',
  'MOST_RELIABLE',
] as const;
export type MatchPreset = (typeof MATCH_PRESETS)[number];

export const MATCH_PRESET_LABELS: Record<MatchPreset, string> = {
  BALANCED: 'Balanced',
  CHEAPEST: 'Cheapest',
  FASTEST: 'Fastest',
  CLOSEST: 'Closest',
  MOST_RELIABLE: 'Most reliable',
};

export type MatchFactorKey = 'distance' | 'cost' | 'power' | 'reliability' | 'availability';

export const MATCH_WEIGHTS: Record<MatchPreset, Record<MatchFactorKey, number>> = {
  BALANCED: { distance: 0.25, cost: 0.25, power: 0.15, reliability: 0.2, availability: 0.15 },
  CHEAPEST: { distance: 0.15, cost: 0.5, power: 0.1, reliability: 0.15, availability: 0.1 },
  FASTEST: { distance: 0.15, cost: 0.1, power: 0.5, reliability: 0.15, availability: 0.1 },
  CLOSEST: { distance: 0.5, cost: 0.15, power: 0.1, reliability: 0.15, availability: 0.1 },
  MOST_RELIABLE: { distance: 0.15, cost: 0.15, power: 0.1, reliability: 0.4, availability: 0.2 },
};

export const AVAILABILITY_FACTOR: Record<AvailabilityLevel, number> = {
  ISSUE_REPORTED: 0.2,
  HOST_CONFIRMED: 1,
  RECENTLY_USED: 0.85,
  SCHEDULED_ONLY: 0.6,
  NOT_RECENTLY_CONFIRMED: 0.35,
};

/** Reliability used when a charger is still "New". */
export const RELIABILITY_PRIOR = 0.6;

export interface MatchCandidate {
  id: string;
  distanceKm: number;
  /** Cost of an hour of charging at full power, so per-hour and per-kWh compare. */
  hourlyCostPaise: number;
  powerKw: number;
  reliability: ReliabilityDto;
  availability: AvailabilityDto;
}

export interface MatchDto {
  rank: number;
  score: number;
  preset: MatchPreset;
  factors: ScoreFactor<MatchFactorKey>[];
  explanation: string;
  caveats: string[];
}

const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

/**
 * Scores every candidate 0–100 and ranks them. Ties: larger reliability sample, then nearer.
 * Cost is min–max normalised across the candidates (cheaper = higher; all equal → 1); power is
 * compared with the most powerful candidate, so no one is rewarded for power nobody offers.
 */
export function rankMatches(
  candidates: MatchCandidate[],
  preset: MatchPreset,
  maxDistanceKm: number,
): Map<string, MatchDto> {
  const weights = MATCH_WEIGHTS[preset];
  const costs = candidates.map((c) => c.hourlyCostPaise);
  const minCost = Math.min(...costs);
  const maxCost = Math.max(...costs);
  const maxPower = Math.max(...candidates.map((c) => c.powerKw));
  const cheapestCount = costs.filter((c) => c === minCost).length;

  const scored = candidates.map((c) => {
    const values: Record<MatchFactorKey, number> = {
      distance: Math.max(0, 1 - c.distanceKm / maxDistanceKm),
      cost: maxCost === minCost ? 1 : (maxCost - c.hourlyCostPaise) / (maxCost - minCost),
      power: maxPower > 0 ? Math.min(1, c.powerKw / maxPower) : 1,
      reliability: c.reliability.score === null ? RELIABILITY_PRIOR : c.reliability.score / 100,
      availability: AVAILABILITY_FACTOR[c.availability.level],
    };
    const details: Record<MatchFactorKey, string> = {
      distance: `${c.distanceKm.toFixed(1)} km away`,
      cost:
        c.hourlyCostPaise === minCost && candidates.length > 1 && cheapestCount === 1
          ? `about ${rupees(c.hourlyCostPaise)} per hour (lowest of ${candidates.length})`
          : `about ${rupees(c.hourlyCostPaise)} per hour`,
      power: `${c.powerKw} kW`,
      reliability:
        c.reliability.score === null
          ? 'new charger, neutral 60 used'
          : `reliability ${c.reliability.score}`,
      availability: c.availability.label.toLowerCase(),
    };
    const labels: Record<MatchFactorKey, string> = {
      distance: 'Distance',
      cost: 'Cost',
      power: 'Charging power',
      reliability: 'Reliability',
      availability: 'Availability confidence',
    };
    const factors = (Object.keys(weights) as MatchFactorKey[]).map((key) => ({
      key,
      label: labels[key],
      value: round(values[key]),
      weight: weights[key],
      points: round(values[key] * weights[key] * 100, 1),
      detail: details[key],
    }));
    const score = Math.round(factors.reduce((sum, f) => sum + values[f.key] * f.weight * 100, 0));

    const caveats: string[] = [];
    if (c.reliability.display === 'NEW')
      caveats.push('New charger: not enough bookings to rate yet.');
    if (c.reliability.display === 'LIMITED') {
      caveats.push(`Reliability is based on limited data (${c.reliability.sampleSize} bookings).`);
    }
    if (c.availability.level === 'ISSUE_REPORTED') caveats.push('A problem was reported recently.');
    const strongest = [...factors].sort((a, b) => b.points - a.points).slice(0, 2);
    return { c, score, factors, caveats, strongest };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.c.reliability.sampleSize - a.c.reliability.sampleSize ||
      a.c.distanceKm - b.c.distanceKm ||
      a.c.id.localeCompare(b.c.id),
  );
  return new Map(
    scored.map(({ c, score, factors, caveats, strongest }, index) => [
      c.id,
      {
        rank: index + 1,
        score,
        preset,
        factors,
        explanation: `Ranked #${index + 1}: ${strongest.map((f) => f.detail).join(', ')}.`,
        caveats,
      },
    ]),
  );
}
