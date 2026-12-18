import { z } from 'zod';
import type { BookingStatus, PricingModel } from '../../constants/domain';
import { SLOT_MINUTES } from '../../constants/domain';
import { MINUTE_MS, zonedParts } from '../time';

const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Booking rules (PROJECT_CONTEXT §8.2). Defaults live here; PlatformConfig key `booking.policy`
 * may override them, and every booking stores the values in force when it was made.
 */
export const bookingPolicySchema = z.object({
  /** A booking must start at least this far ahead. */
  minLeadMinutes: z.number().int().min(0).max(1440),
  /** ...and at most this far ahead. */
  maxAdvanceDays: z.number().int().min(1).max(90),
  /** A request expires if the host does not answer within this time... */
  hostResponseHours: z.number().int().min(1).max(72),
  /** ...or this long before the start, whichever comes first. */
  responseCutoffMinutes: z.number().int().min(0).max(720),
  /** Check-in opens this long before the start (Phase 6). */
  checkInOpensMinutes: z.number().int().min(0).max(120),
  /** A confirmed booking without check-in this long after the start becomes a no-show. */
  graceMinutes: z.number().int().min(0).max(120),
  /** Cancelling closer than this to the start counts as a late cancellation. */
  lateCancelHours: z.number().int().min(0).max(72),
  /** This many no-shows within `noShowWindowDays`... */
  noShowLimit: z.number().int().min(1).max(10),
  noShowWindowDays: z.number().int().min(1).max(365),
  /** ...limit the user to one active request-only booking for this many days. */
  restrictionDays: z.number().int().min(1).max(365),
  /** Shown in host earnings estimates only; no money moves. */
  commissionPct: z.number().min(0).max(50),
});
export type BookingPolicy = z.infer<typeof bookingPolicySchema>;

export const DEFAULT_BOOKING_POLICY: BookingPolicy = {
  minLeadMinutes: 30,
  maxAdvanceDays: 30,
  hostResponseHours: 12,
  responseCutoffMinutes: 30,
  checkInOpensMinutes: 15,
  graceMinutes: 15,
  lateCancelHours: 2,
  noShowLimit: 2,
  noShowWindowDays: 30,
  restrictionDays: 14,
  commissionPct: 10,
};

/** The latest moment a host may answer a request: min(created + 12 h, start − 30 min). */
export function hostRespondBy(createdAt: Date, startAt: Date, policy: BookingPolicy): Date {
  return new Date(
    Math.min(
      createdAt.getTime() + policy.hostResponseHours * HOUR_MS,
      startAt.getTime() - policy.responseCutoffMinutes * MINUTE_MS,
    ),
  );
}

export function isLateCancellation(now: Date, startAt: Date, policy: BookingPolicy): boolean {
  return startAt.getTime() - now.getTime() < policy.lateCancelHours * HOUR_MS;
}

/**
 * When check-in is possible (§8.2): from `checkInOpensMinutes` before the start until the
 * grace period ends. A confirmed booking not checked in by `closesAt` becomes a no-show.
 */
export function checkInWindow(
  startAt: Date,
  policy: BookingPolicy,
): { opensAt: Date; closesAt: Date } {
  return {
    opensAt: new Date(startAt.getTime() - policy.checkInOpensMinutes * MINUTE_MS),
    closesAt: new Date(startAt.getTime() + policy.graceMinutes * MINUTE_MS),
  };
}

export interface TimedBooking {
  status: BookingStatus;
  startAt: Date;
  endAt: Date;
  hostRespondBy: Date | null;
}

/**
 * The transition time alone causes, if one is due (§8.3 rule 4): unanswered requests expire,
 * confirmed bookings without check-in become no-shows, check-ins end with the booking.
 */
export function dueTransition(
  booking: TimedBooking,
  now: Date,
  policy: BookingPolicy,
): 'EXPIRED' | 'NO_SHOW' | 'COMPLETED' | null {
  const t = now.getTime();
  switch (booking.status) {
    case 'PENDING': {
      const deadline = booking.hostRespondBy ?? booking.startAt;
      return t >= deadline.getTime() ? 'EXPIRED' : null;
    }
    case 'CONFIRMED':
      return t > booking.startAt.getTime() + policy.graceMinutes * MINUTE_MS ? 'NO_SHOW' : null;
    case 'CHECKED_IN':
      return t >= booking.endAt.getTime() ? 'COMPLETED' : null;
    default:
      return null;
  }
}

/**
 * When a user's no-show restriction ends, or null if none applies: once `noShowLimit`
 * no-shows fall within `noShowWindowDays`, the user is limited for `restrictionDays` from the
 * latest of them.
 */
export function noShowRestrictionEnds(
  noShowTimes: Date[],
  now: Date,
  policy: BookingPolicy,
): Date | null {
  const times = noShowTimes.map((time) => time.getTime()).sort((a, b) => a - b);
  let ends: number | null = null;
  for (let i = policy.noShowLimit - 1; i < times.length; i++) {
    const latest = times[i] ?? 0;
    const earliest = times[i - (policy.noShowLimit - 1)] ?? 0;
    if (latest - earliest <= policy.noShowWindowDays * DAY_MS) {
      ends = latest + policy.restrictionDays * DAY_MS;
    }
  }
  return ends !== null && ends > now.getTime() ? new Date(ends) : null;
}

export interface BookingTimeInput {
  startAt: Date;
  endAt: Date;
  now: Date;
  timeZone: string;
  minBookingMinutes: number;
  maxBookingMinutes: number;
  policy: BookingPolicy;
}

export interface FieldProblem {
  path: string;
  message: string;
}

const onGrid = (instant: Date, timeZone: string) =>
  instant.getTime() % MINUTE_MS === 0 &&
  zonedParts(instant, timeZone).minuteOfDay % SLOT_MINUTES === 0;

/** Checks the slot grid, the charger's length limits, lead time and how far ahead. */
export function bookingTimeProblems(input: BookingTimeInput): FieldProblem[] {
  const { startAt, endAt, now, timeZone, policy } = input;
  const problems: FieldProblem[] = [];
  const minutes = (endAt.getTime() - startAt.getTime()) / MINUTE_MS;

  if (!onGrid(startAt, timeZone)) {
    problems.push({ path: 'startAt', message: `Start on a ${SLOT_MINUTES}-minute mark` });
  } else if (startAt.getTime() < now.getTime() + policy.minLeadMinutes * MINUTE_MS) {
    problems.push({
      path: 'startAt',
      message: `Book at least ${policy.minLeadMinutes} minutes ahead`,
    });
  } else if (startAt.getTime() > now.getTime() + policy.maxAdvanceDays * DAY_MS) {
    problems.push({
      path: 'startAt',
      message: `Book at most ${policy.maxAdvanceDays} days ahead`,
    });
  }

  if (!onGrid(endAt, timeZone)) {
    problems.push({ path: 'endAt', message: `End on a ${SLOT_MINUTES}-minute mark` });
  } else if (minutes < input.minBookingMinutes) {
    problems.push({
      path: 'endAt',
      message: `This charger takes bookings of at least ${input.minBookingMinutes} minutes`,
    });
  } else if (minutes > input.maxBookingMinutes) {
    problems.push({
      path: 'endAt',
      message: `This charger takes bookings of at most ${input.maxBookingMinutes / 60} hours`,
    });
  }
  return problems;
}

/**
 * The amount shown on a booking, in paise. Per-hour: the booked time. Per-kWh: the most the
 * booking could cost, charging at full power (charger, or the car if it takes less) for the
 * whole time; the real energy is usually less.
 */
export function estimateBookingAmount({
  pricingModel,
  priceAmount,
  minutes,
  chargerPowerKw,
  vehicleMaxKw,
}: {
  pricingModel: PricingModel;
  priceAmount: number;
  minutes: number;
  chargerPowerKw: number;
  vehicleMaxKw?: number | null;
}): number {
  const hours = minutes / 60;
  if (pricingModel === 'PER_HOUR') return Math.round(priceAmount * hours);
  const kw = Math.min(chargerPowerKw, vehicleMaxKw ?? chargerPowerKw);
  return Math.round(priceAmount * kw * hours);
}
