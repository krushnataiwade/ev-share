import { type ChargerStatus, formatPaise, type PricingModel } from '@ev-share/shared';

/** 1080 → "6:00 PM", 0 and 1440 → "12:00 AM" / "midnight". */
export function formatMinutes(minutes: number): string {
  if (minutes === 24 * 60) return 'midnight';
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = hours24 < 12 ? 'AM' : 'PM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

/** "6:00 PM – 10:00 PM" */
export const formatWindow = (start: number, end: number) =>
  `${formatMinutes(start)} – ${formatMinutes(end)}`;

/** 120 → "2 h", 90 → "1 h 30 min", 30 → "30 min" */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "₹90 / hour", "₹18.50 / kWh", "Free" */
export function formatPrice(priceAmount: number, model: PricingModel): string {
  if (priceAmount === 0) return 'Free';
  return `${formatPaise(priceAmount)} / ${model === 'PER_HOUR' ? 'hour' : 'kWh'}`;
}

export const STATUS_LABELS: Record<ChargerStatus, string> = {
  DRAFT: 'Draft',
  ACTIVE: 'Published',
  INACTIVE: 'Hidden',
  SUSPENDED: 'Suspended',
};
