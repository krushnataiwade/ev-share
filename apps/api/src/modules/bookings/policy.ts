import { type BookingPolicy, bookingPolicySchema, DEFAULT_BOOKING_POLICY } from '@ev-share/shared';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';

/** PlatformConfig key whose value may override some booking rules (ADR-18). */
export const BOOKING_POLICY_KEY = 'booking.policy';

/** Defaults merged with a stored value; an invalid stored value is ignored and logged. */
function withDefaults(value: unknown): BookingPolicy {
  const stored = typeof value === 'object' && value !== null ? value : {};
  const parsed = bookingPolicySchema.safeParse({ ...DEFAULT_BOOKING_POLICY, ...stored });
  if (parsed.success) return parsed.data;
  logger.warn({ issues: parsed.error.issues }, 'Ignoring invalid booking policy');
  return DEFAULT_BOOKING_POLICY;
}

/** The rules in force now. */
export async function getBookingPolicy(): Promise<BookingPolicy> {
  const row = await prisma.platformConfig.findUnique({ where: { key: BOOKING_POLICY_KEY } });
  return row ? withDefaults(row.value) : DEFAULT_BOOKING_POLICY;
}

/** The rules a booking was made under. */
export const policyOf = (snapshot: unknown): BookingPolicy => withDefaults(snapshot);
