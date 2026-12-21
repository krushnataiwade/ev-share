import { describe, expect, it } from 'vitest';
import {
  ago,
  availabilityConfidence,
  computeReliability,
  type MatchCandidate,
  rankMatches,
  type ReliabilityInput,
} from './scores';

const none: ReliabilityInput = {
  completed: 0,
  hostCancels: 0,
  hostLateCancels: 0,
  accessFailures: 0,
  expiredRequests: 0,
  ratingSum: 0,
  ratingCount: 0,
  faultReports: 0,
};

describe('computeReliability', () => {
  it('shows no number for a new charger but still explains the starting values', () => {
    const r = computeReliability(none);
    expect(r).toMatchObject({ score: null, display: 'NEW', band: null, sampleSize: 0 });
    // No ratings: the rating factor is dropped and the weights renormalised (0.5 + 0.2).
    expect(r.factors.map((f) => [f.key, f.weight])).toEqual([
      ['fulfilment', 0.71],
      ['faultFree', 0.29],
    ]);
  });

  it('blends thin data toward the prior (shrinkage)', () => {
    // 4 completed, nothing else: observed 1.0 → (4·1 + 5·0.8) / 9 = 0.889.
    const r = computeReliability({ ...none, completed: 4 });
    expect(r.display).toBe('LIMITED');
    expect(r.factors[0]?.value).toBe(0.89);
    // (0.889·0.5 + 1·0.2) / 0.7 = 92.
    expect(r.score).toBe(92);
  });

  it('weights host failures and gives a band from 10 bookings', () => {
    const r = computeReliability({
      ...none,
      completed: 10,
      hostLateCancels: 2,
      accessFailures: 1,
      ratingSum: 40,
      ratingCount: 10,
      faultReports: 1,
    });
    // fulfilment observed 10 / (10 + 3 + 2) = 0.667, n = 13 → (13·0.667 + 4) / 18 = 0.704
    // rating (40 + 10.5) / 13 = 3.885 → 0.721; fault-free 0.75
    // 0.704·0.5 + 0.721·0.3 + 0.75·0.2 = 0.718
    expect(r).toMatchObject({ score: 72, display: 'RATED', band: 'Good', sampleSize: 13 });
    expect(r.factors.reduce((s, f) => s + f.points, 0)).toBeCloseTo(71.8, 0);
  });

  it('never lets user no-shows lower the score (they are not inputs at all)', () => {
    expect(computeReliability({ ...none, completed: 12 }).band).toBe('Excellent');
  });
});

describe('availabilityConfidence', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  const h = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  const base = {
    lastOpenIssueAt: null,
    hostConfirmedAt: null,
    lastCompletedAt: null,
    lastFaultAt: null,
    listingUpdatedAt: h(24 * 60),
  };

  it('takes the first matching level in priority order', () => {
    expect(
      availabilityConfidence({ ...base, hostConfirmedAt: h(3), lastOpenIssueAt: h(48) }, now).level,
    ).toBe('ISSUE_REPORTED');
    expect(availabilityConfidence({ ...base, hostConfirmedAt: h(3) }, now).label).toBe(
      'Host confirmed availability 3 h ago',
    );
    expect(availabilityConfidence({ ...base, lastCompletedAt: h(48) }, now).label).toBe(
      'Used successfully 2 days ago',
    );
    expect(availabilityConfidence({ ...base, listingUpdatedAt: h(24 * 10) }, now).level).toBe(
      'SCHEDULED_ONLY',
    );
    expect(availabilityConfidence(base, now).level).toBe('NOT_RECENTLY_CONFIRMED');
  });

  it('does not count a recent use followed by a fault report', () => {
    const level = availabilityConfidence(
      { ...base, lastCompletedAt: h(48), lastFaultAt: h(24), listingUpdatedAt: h(24 * 40) },
      now,
    ).level;
    expect(level).toBe('NOT_RECENTLY_CONFIRMED');
  });

  it('formats elapsed time simply', () => {
    expect(ago(h(0.5), now)).toBe('less than an hour ago');
    expect(ago(h(25), now)).toBe('1 day ago');
  });
});

describe('rankMatches', () => {
  const reliability = computeReliability({ ...none, completed: 12 });
  const fresh = computeReliability(none);
  const scheduled = { level: 'SCHEDULED_ONLY' as const, label: 'Scheduled availability' };
  const near: MatchCandidate = {
    id: 'a',
    distanceKm: 1,
    hourlyCostPaise: 3000,
    powerKw: 3.3,
    reliability: fresh,
    availability: scheduled,
  };
  const cheapFast: MatchCandidate = {
    id: 'b',
    distanceKm: 9,
    hourlyCostPaise: 1500,
    powerKw: 7.4,
    reliability,
    availability: { level: 'HOST_CONFIRMED', label: 'Host confirmed availability 2 h ago' },
  };

  it('explains each score with factors that add up', () => {
    const ranks = rankMatches([near, cheapFast], 'BALANCED', 10);
    const b = ranks.get('b')!;
    expect(b.rank).toBe(1);
    expect(b.factors.reduce((s, f) => s + f.points, 0)).toBeCloseTo(b.score, 0);
    expect(b.explanation).toMatch(/^Ranked #1: about ₹15 per hour \(lowest of 2\)/);
    expect(ranks.get('a')!.caveats).toContain('New charger: not enough bookings to rate yet.');
  });

  it('lets the preset change the order', () => {
    expect(rankMatches([near, cheapFast], 'CLOSEST', 10).get('a')!.rank).toBe(1);
    expect(rankMatches([near, cheapFast], 'CHEAPEST', 10).get('b')!.rank).toBe(1);
  });

  it('gives everyone full cost points when prices are equal', () => {
    const ranks = rankMatches([near, { ...near, id: 'c' }], 'BALANCED', 10);
    expect(ranks.get('a')!.factors.find((f) => f.key === 'cost')!.value).toBe(1);
  });
});
