import {
  ACTIVE_BOOKING_STATUSES,
  type BookingDto,
  type bookingListQuerySchema,
  bookingTimeProblems,
  type createBookingSchema,
  estimateBookingAmount,
  expandWeeklyRules,
  fitsWithin,
  guardedRules,
  type hostBookingListQuerySchema,
  hostRespondBy,
  isLateCancellation,
  noShowRestrictionEnds,
  type PageMeta,
} from '@ev-share/shared';
import type { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client';
import type { Clock } from '../../lib/clock';
import { isExclusionViolation, isUniqueViolation } from '../../lib/dbErrors';
import {
  AppError,
  businessRule,
  fieldError,
  fieldErrors,
  forbidden,
  notFound,
  slotUnavailable,
} from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { busyIntervals, lockCharger } from '../availability/availability.service';
import type { Viewer } from '../chargers/chargers.service';
import { loadGuardOf } from '../chargers/loadGuard';
import {
  BOOKING_INCLUDE,
  type BookingRow,
  noticeContext,
  toBookingDto,
  type ViewerRole,
} from './booking.mapper';
import { settleDueBookings, statusConflict, transition } from './lifecycle';
import { notices } from './notices';
import { settleFinishedSession } from '../sessions/sessions.service';
import { getBookingPolicy, policyOf } from './policy';

const DAY_MS = 24 * 60 * 60_000;
const TAKEN = 'This time was just booked by someone else. Please choose another slot.';

const active = { in: [...ACTIVE_BOOKING_STATUSES] };

/** e.g. "2 Jan 2027" in the charger's time zone. */
const formatDay = (instant: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(instant);

function roleOf(row: BookingRow, viewer: Viewer): ViewerRole | null {
  if (row.userId === viewer.userId) return 'DRIVER';
  if (row.charger.hostId === viewer.userId) return 'HOST';
  if (viewer.roles.includes('ADMIN')) return 'ADMIN';
  return null;
}

export const reload = async (id: string) =>
  prisma.booking.findUniqueOrThrow({ where: { id }, include: BOOKING_INCLUDE });

/**
 * Settles due transitions and a charging session that finished by itself, then loads a
 * booking the viewer takes part in (404 otherwise).
 */
export async function loadForViewer(id: string, viewer: Viewer, clock: Clock) {
  const now = clock.now();
  await settleDueBookings(now, { id });
  const found = await prisma.booking.findUnique({ where: { id }, include: BOOKING_INCLUDE });
  const role = found ? roleOf(found, viewer) : null;
  if (!found || !role) throw notFound('Booking not found');
  const row = (await settleFinishedSession(found, now)) ? await reload(id) : found;
  return { row, role };
}

/**
 * Every check a booking request must pass before the time is locked: the charger takes
 * bookings and is not the viewer's own, the car is theirs and fits, the time follows the grid,
 * the charger's limits and weekly hours, and the no-show limit decides INSTANT or REQUEST.
 * Shared by `createBooking` and ChargeMate's booking proposals, so both apply the same rules.
 */
export async function prepareBooking(
  viewer: Viewer,
  input: z.output<typeof createBookingSchema>,
  now: Date,
) {
  const policy = await getBookingPolicy();
  const charger = await prisma.charger.findUnique({
    where: { id: input.chargerId },
    select: {
      id: true,
      hostId: true,
      status: true,
      title: true,
      locality: true,
      timezone: true,
      chargerType: true,
      powerKw: true,
      connectorTypes: true,
      pricingModel: true,
      priceAmount: true,
      bookingMode: true,
      minBookingMinutes: true,
      maxBookingMinutes: true,
      sanctionedLoadKw: true,
      homePeakKw: true,
      busyStartMinute: true,
      busyEndMinute: true,
      host: { select: { status: true } },
      availabilityRules: { select: { dayOfWeek: true, startMinute: true, endMinute: true } },
    },
  });
  if (!charger || charger.status !== 'ACTIVE' || charger.host.status !== 'ACTIVE') {
    throw fieldError('chargerId', 'This charger is not taking bookings.');
  }
  if (charger.hostId === viewer.userId) throw businessRule('You cannot book your own charger.');

  let vehicleMaxKw: number | null = null;
  if (input.vehicleId) {
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: input.vehicleId, userId: viewer.userId },
    });
    if (!vehicle) throw fieldError('vehicleId', 'Choose one of your own cars.');
    if (!vehicle.connectorTypes.some((type) => charger.connectorTypes.includes(type))) {
      throw businessRule('This car has no connector that fits this charger.', [
        { path: 'vehicleId', message: 'No matching connector' },
      ]);
    }
    vehicleMaxKw =
      (charger.chargerType === 'AC' ? vehicle.maxAcKw : vehicle.maxDcKw)?.toNumber() ?? null;
  }

  const timeProblems = bookingTimeProblems({
    startAt: input.startAt,
    endAt: input.endAt,
    now,
    timeZone: charger.timezone,
    minBookingMinutes: charger.minBookingMinutes,
    maxBookingMinutes: charger.maxBookingMinutes,
    policy,
  });
  if (timeProblems.length > 0)
    throw fieldErrors('Choose a time this charger can be booked.', timeProblems);

  const start = input.startAt.getTime();
  const end = input.endAt.getTime();
  const open = expandWeeklyRules(charger.availabilityRules, start, end, charger.timezone);
  if (!fitsWithin(open, start, end)) {
    throw businessRule(
      'The charger is not open for all of this time. Choose a time within its weekly hours.',
      [{ path: 'startAt', message: 'Outside the charger’s hours' }],
    );
  }
  const guarded = guardedRules(
    charger.availabilityRules,
    loadGuardOf(charger),
    charger.powerKw.toNumber(),
  );
  if (!fitsWithin(expandWeeklyRules(guarded, start, end, charger.timezone), start, end)) {
    throw businessRule(
      'The host’s home uses a lot of power at this time, so the charger is closed then (Load Guard). Choose another time.',
      [{ path: 'startAt', message: 'Closed by Load Guard' }],
    );
  }

  // No-show protection (§8.2): after repeated no-shows, one request-only booking at a time.
  const noShows = await prisma.booking.findMany({
    where: {
      userId: viewer.userId,
      status: 'NO_SHOW',
      startAt: {
        gte: new Date(now.getTime() - (policy.noShowWindowDays + policy.restrictionDays) * DAY_MS),
      },
    },
    select: { startAt: true },
  });
  const restrictedUntil = noShowRestrictionEnds(
    noShows.map((row) => row.startAt),
    now,
    policy,
  );
  const status = charger.bookingMode === 'INSTANT' && !restrictedUntil ? 'CONFIRMED' : 'PENDING';
  const minutes = (end - start) / 60_000;
  const estimatedAmount = estimateBookingAmount({
    pricingModel: charger.pricingModel,
    priceAmount: charger.priceAmount,
    minutes,
    chargerPowerKw: charger.powerKw.toNumber(),
    vehicleMaxKw,
  });
  return { charger, policy, restrictedUntil, status, estimatedAmount } as const;
}

export interface CreateBookingResult {
  booking: BookingDto;
  /** False when an `Idempotency-Key` retry returned the booking made the first time. */
  created: boolean;
}

/**
 * `POST /bookings`. INSTANT chargers confirm at once, REQUEST chargers wait for the host.
 * Checks run cheapest first; the overlap check runs under a charger lock, and the database
 * exclusion constraint is the final guard (§8.3 rule 1).
 */
export async function createBooking(
  viewer: Viewer,
  input: z.output<typeof createBookingSchema>,
  idempotencyKey: string | undefined,
  clock: Clock,
): Promise<CreateBookingResult> {
  const replay = async (): Promise<CreateBookingResult | null> => {
    if (!idempotencyKey) return null;
    const existing = await prisma.booking.findUnique({
      where: { userId_idempotencyKey: { userId: viewer.userId, idempotencyKey } },
      include: BOOKING_INCLUDE,
    });
    if (!existing) return null;
    const same =
      existing.chargerId === input.chargerId &&
      existing.startAt.getTime() === input.startAt.getTime() &&
      existing.endAt.getTime() === input.endAt.getTime();
    if (!same) {
      throw businessRule('This Idempotency-Key was already used for a different booking.');
    }
    return { booking: toBookingDto(existing, 'DRIVER', clock.now()), created: false };
  };
  const earlier = await replay();
  if (earlier) return earlier;

  const now = clock.now();
  const { charger, policy, restrictedUntil, status, estimatedAmount } = await prepareBooking(
    viewer,
    input,
    now,
  );

  try {
    const row = await prisma.$transaction(async (tx) => {
      await lockCharger(tx, charger.id);
      // A retry that waited for the lock finds the booking its first attempt made.
      if (idempotencyKey) {
        const made = await tx.booking.findUnique({
          where: { userId_idempotencyKey: { userId: viewer.userId, idempotencyKey } },
          select: { id: true },
        });
        if (made) return null;
      }
      if ((await busyIntervals(tx, charger.id, input.startAt, input.endAt)).length > 0) {
        throw slotUnavailable(TAKEN);
      }
      if (restrictedUntil) {
        const held = await tx.booking.count({
          where: { userId: viewer.userId, status: active, endAt: { gt: now } },
        });
        if (held > 0) {
          throw businessRule(
            `After ${policy.noShowLimit} missed bookings in ${policy.noShowWindowDays} days you can hold one booking at a time, as a request, until ${formatDay(restrictedUntil, charger.timezone)}.`,
          );
        }
      }
      const created = await tx.booking.create({
        data: {
          chargerId: charger.id,
          userId: viewer.userId,
          vehicleId: input.vehicleId ?? null,
          startAt: input.startAt,
          endAt: input.endAt,
          status,
          idempotencyKey: idempotencyKey ?? null,
          pricingModelSnapshot: charger.pricingModel,
          unitPriceSnapshot: charger.priceAmount,
          estimatedAmount,
          commissionPctSnapshot: policy.commissionPct,
          policySnapshot: policy,
          hostRespondBy: status === 'PENDING' ? hostRespondBy(now, input.startAt, policy) : null,
          respondedAt: status === 'CONFIRMED' ? now : null,
        },
        include: BOOKING_INCLUDE,
      });
      await tx.bookingEvent.create({
        data: {
          bookingId: created.id,
          toStatus: status,
          actorType: 'USER',
          actorId: viewer.userId,
          note:
            restrictedUntil && charger.bookingMode === 'INSTANT'
              ? 'Sent as a request (no-show limit)'
              : null,
        },
      });
      const context = noticeContext(created);
      await tx.notification.createMany({
        data: status === 'CONFIRMED' ? notices.instantBooked(context) : notices.requested(context),
      });
      return created;
    });
    if (!row) {
      const winner = await replay();
      if (winner) return winner;
      throw new Error('Idempotent booking vanished between lock and replay');
    }
    return { booking: toBookingDto(await reload(row.id), 'DRIVER', clock.now()), created: true };
  } catch (err) {
    if (isExclusionViolation(err)) throw slotUnavailable(TAKEN);
    if (isUniqueViolation(err)) {
      // A concurrent retry with the same Idempotency-Key won the race.
      const winner = await replay();
      if (winner) return winner;
    }
    throw err;
  }
}

export async function getBooking(id: string, viewer: Viewer, clock: Clock): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  return toBookingDto(row, role, clock.now());
}

interface Page<T> {
  items: T[];
  meta: PageMeta;
}

async function page(
  where: Prisma.BookingWhereInput,
  orderBy: Prisma.BookingOrderByWithRelationInput,
  role: ViewerRole,
  { page: pageNumber, limit }: { page: number; limit: number },
  now: Date,
): Promise<Page<BookingDto>> {
  const [rows, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      orderBy: [orderBy, { id: 'asc' }],
      include: BOOKING_INCLUDE,
      skip: (pageNumber - 1) * limit,
      take: limit,
    }),
    prisma.booking.count({ where }),
  ]);
  return {
    items: rows.map((row) => toBookingDto(row, role, now)),
    meta: { page: pageNumber, limit, total },
  };
}

/** `GET /bookings/me`: upcoming (soonest first) or past (latest first). */
export async function listMyBookings(
  viewer: Viewer,
  query: z.output<typeof bookingListQuerySchema>,
  clock: Clock,
): Promise<Page<BookingDto>> {
  const now = clock.now();
  await settleDueBookings(now, { userId: viewer.userId });
  const upcoming = { status: active, endAt: { gt: now } };
  return query.scope === 'upcoming'
    ? page({ userId: viewer.userId, ...upcoming }, { startAt: 'asc' }, 'DRIVER', query, now)
    : page({ userId: viewer.userId, NOT: upcoming }, { startAt: 'desc' }, 'DRIVER', query, now);
}

/** `GET /hosts/me/bookings`: requests to answer, upcoming visits, or history. */
export async function listHostBookings(
  viewer: Viewer,
  query: z.output<typeof hostBookingListQuerySchema>,
  clock: Clock,
): Promise<Page<BookingDto>> {
  const now = clock.now();
  const mine = { charger: { hostId: viewer.userId } };
  await settleDueBookings(now, mine);
  switch (query.scope) {
    case 'requests':
      return page({ ...mine, status: 'PENDING' }, { startAt: 'asc' }, 'HOST', query, now);
    case 'upcoming':
      return page(
        { ...mine, status: { in: ['CONFIRMED', 'CHECKED_IN'] }, endAt: { gt: now } },
        { startAt: 'asc' },
        'HOST',
        query,
        now,
      );
    case 'past':
      return page(
        { ...mine, NOT: { status: active, endAt: { gt: now } } },
        { startAt: 'desc' },
        'HOST',
        query,
        now,
      );
  }
}

/** Host answers a request: PENDING → CONFIRMED or REJECTED. */
export async function respondToRequest(
  id: string,
  viewer: Viewer,
  answer: 'approve' | 'reject',
  note: string | null | undefined,
  clock: Clock,
): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  if (role !== 'HOST') throw forbidden('Only the host of this charger can answer this request.');
  if (row.status !== 'PENDING') throw statusConflict(row.status);
  const now = clock.now();
  const context = noticeContext(row, note);
  await transition(
    answer === 'approve'
      ? {
          booking: row,
          to: 'CONFIRMED',
          actor: { type: 'HOST', id: viewer.userId },
          note,
          data: { respondedAt: now },
          notify: notices.approved(context),
        }
      : {
          booking: row,
          to: 'REJECTED',
          actor: { type: 'HOST', id: viewer.userId },
          note,
          data: { respondedAt: now },
          notify: notices.rejected(context),
        },
  );
  return toBookingDto(await reload(id), role, clock.now());
}

/**
 * Driver, host or admin cancels. Attribution and the late flag are recorded because
 * reliability (Phase 8) depends on who broke a commitment and how close to the start.
 */
export async function cancelBooking(
  id: string,
  viewer: Viewer,
  note: string | null | undefined,
  clock: Clock,
): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  if (row.status === 'CHECKED_IN') {
    throw new AppError(
      409,
      'INVALID_STATE_TRANSITION',
      'Charging has started, so this booking can no longer be cancelled. Check out instead.',
    );
  }
  if (row.status === 'PENDING' && role === 'HOST') {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Decline the request instead.');
  }
  if (row.status !== 'PENDING' && row.status !== 'CONFIRMED') throw statusConflict(row.status);

  const now = clock.now();
  const late =
    row.status === 'CONFIRMED' &&
    isLateCancellation(now, row.startAt, policyOf(row.policySnapshot));
  const context = noticeContext(row, note);
  const byRole = {
    DRIVER: { actor: 'USER', reason: 'USER_CANCELLED', notify: notices.cancelledByDriver },
    HOST: { actor: 'HOST', reason: 'HOST_CANCELLED', notify: notices.cancelledByHost },
    ADMIN: { actor: 'ADMIN', reason: 'ADMIN_ACTION', notify: notices.cancelledByAdmin },
  } as const;
  const { actor, reason, notify } = byRole[role];

  await transition({
    booking: row,
    to: 'CANCELLED',
    actor: { type: actor, id: viewer.userId },
    note,
    data: {
      cancelledAt: now,
      cancelledBy: actor,
      cancellationReason: reason,
      cancellationNote: note ?? null,
      isLateCancellation: late,
    },
    notify: notify(context),
  });
  return toBookingDto(await reload(id), role, clock.now());
}
