import { type ActorType, type BookingStatus, canTransition, dueTransition } from '@ev-share/shared';
import type { Prisma } from '../../generated/prisma/client';
import { AppError, invalidTransition } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { endActiveSession } from '../sessions/sessions.service';
import { BOOKING_INCLUDE, type BookingRow, noticeContext } from './booking.mapper';
import { type Notice, notices } from './notices';
import { policyOf } from './policy';

export interface TransitionInput {
  booking: BookingRow;
  to: BookingStatus;
  actor: { type: ActorType; id?: string | null };
  note?: string | null;
  data?: Prisma.BookingUpdateManyMutationInput;
  notify: Notice[];
  /** More writes that must commit with the transition (e.g. ending the charging session). */
  after?: (tx: Prisma.TransactionClient) => Promise<void>;
}

const STATUS_WORDS: Record<BookingStatus, string> = {
  PENDING: 'waiting for the host',
  CONFIRMED: 'confirmed',
  CHECKED_IN: 'checked in',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  REJECTED: 'declined',
  EXPIRED: 'expired',
  NO_SHOW: 'marked as a no-show',
};

export const statusConflict = (status: BookingStatus) =>
  invalidTransition(`This booking is ${STATUS_WORDS[status]}, so this is no longer possible.`);

/**
 * One status change (PROJECT_CONTEXT §8.3 rule 2): a conditional update on the expected
 * current status, the lifecycle event and the notifications, all in the caller's transaction.
 * A concurrent change makes the update match no row, which answers 409.
 */
export async function applyTransition(
  tx: Prisma.TransactionClient,
  { booking, to, actor, note = null, data = {}, notify, after }: TransitionInput,
): Promise<void> {
  if (!canTransition(booking.status, to)) throw statusConflict(booking.status);
  const { count } = await tx.booking.updateMany({
    where: { id: booking.id, status: booking.status },
    data: { ...data, status: to },
  });
  if (count === 0) throw invalidTransition('This booking changed meanwhile. Reload and try again.');
  await tx.bookingEvent.create({
    data: {
      bookingId: booking.id,
      fromStatus: booking.status,
      toStatus: to,
      actorType: actor.type,
      actorId: actor.id ?? null,
      note,
    },
  });
  if (notify.length > 0) await tx.notification.createMany({ data: notify });
  if (after) await after(tx);
}

export const transition = (input: TransitionInput) =>
  prisma.$transaction((tx) => applyTransition(tx, input));

const DUE_NOTICES = {
  EXPIRED: notices.expired,
  NO_SHOW: notices.noShow,
  COMPLETED: notices.completed,
} as const;

/**
 * Applies the transitions time has caused (§8.3 rule 4): requests past their answer deadline
 * expire, confirmed bookings without check-in after the grace period become no-shows, and
 * check-ins end with their booking. Run by the sweeper for everything and, before reads, for
 * the bookings being read (`scope`), so answers never depend on the sweeper's timing.
 * Returns how many bookings changed.
 */
export async function settleDueBookings(
  now: Date,
  scope: Prisma.BookingWhereInput = {},
): Promise<number> {
  const candidates = await prisma.booking.findMany({
    where: {
      AND: [
        scope,
        {
          OR: [
            { status: 'PENDING', hostRespondBy: { lte: now } },
            { status: 'PENDING', hostRespondBy: null, startAt: { lte: now } },
            { status: 'CONFIRMED', startAt: { lt: now } },
            { status: 'CHECKED_IN', endAt: { lte: now } },
          ],
        },
      ],
    },
    include: BOOKING_INCLUDE,
    orderBy: { startAt: 'asc' },
    take: 500,
  });

  let changed = 0;
  for (const booking of candidates) {
    const to = dueTransition(booking, now, policyOf(booking.policySnapshot));
    if (!to) continue;
    try {
      await transition({
        booking,
        to,
        actor: { type: 'SYSTEM' },
        data: to === 'COMPLETED' ? { completedAt: booking.endAt } : {},
        notify: DUE_NOTICES[to](noticeContext(booking)),
        // Charging stops with the booking (§8.2 auto-complete).
        after:
          to === 'COMPLETED'
            ? (tx) => endActiveSession(tx, booking, booking.endAt, 'BOOKING_ENDED')
            : undefined,
      });
      changed++;
    } catch (err) {
      // Someone else (a request, or another sweep) changed it first: nothing left to do.
      if (!(err instanceof AppError && err.code === 'INVALID_STATE_TRANSITION')) throw err;
    }
  }
  return changed;
}
