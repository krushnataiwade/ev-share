import {
  ACTIVE_BOOKING_STATUSES,
  type AvailabilityBlockDto,
  type availabilityBlockSchema,
  type availabilityQuerySchema,
  ceilToSlot,
  type FieldProblem,
  type FreeSlotsDto,
  freeIntervals,
  guardedRules,
  type Interval,
  MAX_AVAILABILITY_DAYS,
  MINUTE_MS,
  SLOT_MINUTES,
  zonedParts,
} from '@ev-share/shared';
import type { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client';
import type { Clock } from '../../lib/clock';
import { fieldErrors, notFound, slotUnavailable } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { getBookingPolicy } from '../bookings/policy';
import { loadForOwner, type Viewer } from '../chargers/chargers.service';
import { loadGuardOf } from '../chargers/loadGuard';

const DAY_MS = 24 * 60 * MINUTE_MS;
const MAX_BLOCK_DAYS = 90;

/** Host blocks and slot-holding bookings that overlap [from, to). */
export async function busyIntervals(
  db: Prisma.TransactionClient,
  chargerId: string,
  from: Date,
  to: Date,
): Promise<Interval[]> {
  const overlapping = { chargerId, startAt: { lt: to }, endAt: { gt: from } };
  const [blocks, bookings] = await Promise.all([
    db.availabilityBlock.findMany({ where: overlapping, select: { startAt: true, endAt: true } }),
    db.booking.findMany({
      where: { ...overlapping, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
      select: { startAt: true, endAt: true },
    }),
  ]);
  return [...blocks, ...bookings].map(({ startAt, endAt }) => ({
    start: startAt.getTime(),
    end: endAt.getTime(),
  }));
}

/**
 * Serialises booking and block changes for one charger, so the overlap pre-checks see every
 * committed booking and block. The exclusion constraint stays the final guard for bookings.
 */
export async function lockCharger(tx: Prisma.TransactionClient, chargerId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Charger" WHERE id = ${chargerId}::uuid FOR UPDATE`;
}

/**
 * `GET /chargers/:id/availability`: free time between the minimum lead time and the booking
 * horizon, at most 14 days per request. Never reveals who booked or why a time is taken.
 */
export async function getFreeSlots(
  chargerId: string,
  viewer: Viewer | undefined,
  query: z.output<typeof availabilityQuerySchema>,
  clock: Clock,
): Promise<FreeSlotsDto> {
  const charger = await prisma.charger.findUnique({
    where: { id: chargerId },
    select: {
      id: true,
      hostId: true,
      status: true,
      timezone: true,
      bookingMode: true,
      minBookingMinutes: true,
      maxBookingMinutes: true,
      powerKw: true,
      sanctionedLoadKw: true,
      homePeakKw: true,
      busyStartMinute: true,
      busyEndMinute: true,
      host: { select: { status: true } },
      availabilityRules: { select: { dayOfWeek: true, startMinute: true, endMinute: true } },
    },
  });
  const bookable = charger?.status === 'ACTIVE' && charger.host.status === 'ACTIVE';
  if (!charger || (!bookable && charger.hostId !== viewer?.userId)) {
    throw notFound('Charger not found');
  }

  const policy = await getBookingPolicy();
  const now = clock.now();
  const tz = charger.timezone;
  const earliest = ceilToSlot(
    new Date(now.getTime() + policy.minLeadMinutes * MINUTE_MS),
    tz,
    SLOT_MINUTES,
  );
  const latestEnd =
    now.getTime() + policy.maxAdvanceDays * DAY_MS + charger.maxBookingMinutes * MINUTE_MS;

  const from = ceilToSlot(
    new Date(Math.max(query.from?.getTime() ?? 0, earliest.getTime())),
    tz,
    SLOT_MINUTES,
  );
  const to = new Date(
    Math.min(
      query.to?.getTime() ?? from.getTime() + 7 * DAY_MS,
      from.getTime() + MAX_AVAILABILITY_DAYS * DAY_MS,
      latestEnd,
    ),
  );

  const windows =
    to > from
      ? freeIntervals({
          rules: guardedRules(
            charger.availabilityRules,
            loadGuardOf(charger),
            charger.powerKw.toNumber(),
          ),
          busy: await busyIntervals(prisma, charger.id, from, to),
          from: from.getTime(),
          to: to.getTime(),
          timeZone: tz,
        }).filter((window) => window.end - window.start >= charger.minBookingMinutes * MINUTE_MS)
      : [];

  return {
    chargerId: charger.id,
    timezone: tz,
    bookingMode: charger.bookingMode,
    slotMinutes: SLOT_MINUTES,
    minBookingMinutes: charger.minBookingMinutes,
    maxBookingMinutes: charger.maxBookingMinutes,
    from: from.toISOString(),
    to: (to > from ? to : from).toISOString(),
    windows: windows.map((window) => ({
      startAt: new Date(window.start).toISOString(),
      endAt: new Date(window.end).toISOString(),
    })),
  };
}

const toBlockDto = (row: {
  id: string;
  startAt: Date;
  endAt: Date;
  reason: string | null;
  createdAt: Date;
}): AvailabilityBlockDto => ({
  id: row.id,
  startAt: row.startAt.toISOString(),
  endAt: row.endAt.toISOString(),
  reason: row.reason,
  createdAt: row.createdAt.toISOString(),
});

/** The host's blocks that have not ended yet. */
export async function listBlocks(
  chargerId: string,
  viewer: Viewer,
  clock: Clock,
): Promise<AvailabilityBlockDto[]> {
  await loadForOwner(chargerId, viewer, { allowAdmin: true });
  const rows = await prisma.availabilityBlock.findMany({
    where: { chargerId, endAt: { gt: clock.now() } },
    orderBy: { startAt: 'asc' },
  });
  return rows.map(toBlockDto);
}

/** Closes the charger for a while. Refused over an active booking: cancel that first. */
export async function createBlock(
  chargerId: string,
  viewer: Viewer,
  input: z.output<typeof availabilityBlockSchema>,
  clock: Clock,
): Promise<AvailabilityBlockDto> {
  const charger = await loadForOwner(chargerId, viewer, { allowAdmin: false });
  const now = clock.now();
  const problems: FieldProblem[] = [];
  const onGrid = (instant: Date) =>
    instant.getTime() % MINUTE_MS === 0 &&
    zonedParts(instant, charger.timezone).minuteOfDay % SLOT_MINUTES === 0;
  if (!onGrid(input.startAt)) {
    problems.push({ path: 'startAt', message: `Start on a ${SLOT_MINUTES}-minute mark` });
  }
  if (!onGrid(input.endAt)) {
    problems.push({ path: 'endAt', message: `End on a ${SLOT_MINUTES}-minute mark` });
  } else if (input.endAt <= now) {
    problems.push({ path: 'endAt', message: 'Choose a time that has not passed' });
  } else if (input.endAt.getTime() - input.startAt.getTime() > MAX_BLOCK_DAYS * DAY_MS) {
    problems.push({ path: 'endAt', message: `Block at most ${MAX_BLOCK_DAYS} days at a time` });
  }
  if (problems.length > 0) throw fieldErrors('Check the times.', problems);

  const row = await prisma.$transaction(async (tx) => {
    await lockCharger(tx, chargerId);
    const clash = await tx.booking.count({
      where: {
        chargerId,
        status: { in: [...ACTIVE_BOOKING_STATUSES] },
        startAt: { lt: input.endAt },
        endAt: { gt: input.startAt },
      },
    });
    if (clash > 0) {
      throw slotUnavailable(
        'There are bookings in this time. Cancel them first, or choose another time.',
      );
    }
    return tx.availabilityBlock.create({
      data: { chargerId, startAt: input.startAt, endAt: input.endAt, reason: input.reason },
    });
  });
  return toBlockDto(row);
}

export async function deleteBlock(
  chargerId: string,
  blockId: string,
  viewer: Viewer,
): Promise<void> {
  await loadForOwner(chargerId, viewer, { allowAdmin: false });
  const { count } = await prisma.availabilityBlock.deleteMany({
    where: { id: blockId, chargerId },
  });
  if (count === 0) throw notFound('Block not found');
}
