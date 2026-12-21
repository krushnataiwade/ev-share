import type { ChargerScoresDto } from '@ev-share/shared';

/** "New: not enough data yet", "72 · Limited data (4 bookings)" or "91 · Excellent". */
export function reliabilityText({ reliability }: Pick<ChargerScoresDto, 'reliability'>): string {
  if (reliability.score === null) return 'New: not enough data yet';
  if (reliability.band) return `${reliability.score} · ${reliability.band}`;
  return `${reliability.score} · Limited data (${reliability.sampleSize} bookings)`;
}
