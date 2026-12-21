import {
  type BookingDto,
  type ChargerReviewsDto,
  type createReviewSchema,
  type RatingSummaryDto,
  REVIEW_WINDOW_DAYS,
  type ReviewDto,
} from '@ev-share/shared';
import type { z } from 'zod';
import type { Clock } from '../../lib/clock';
import { isUniqueViolation } from '../../lib/dbErrors';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { toBookingDto } from '../bookings/booking.mapper';
import { loadForViewer, reload } from '../bookings/bookings.service';
import type { Viewer } from '../chargers/chargers.service';
import { firstName, reviewDeadline, toReviewDto } from './review.mapper';

/** Average stars (one decimal) and count of published reviews, per charger. */
export async function ratingSummaries(
  chargerIds: string[],
): Promise<Map<string, RatingSummaryDto>> {
  if (chargerIds.length === 0) return new Map();
  const groups = await prisma.review.groupBy({
    by: ['chargerId'],
    where: { chargerId: { in: chargerIds }, status: 'PUBLISHED' },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(
    groups.map((g) => [
      g.chargerId,
      { average: Math.round((g._avg.rating ?? 0) * 10) / 10, count: g._count._all },
    ]),
  );
}

/** `POST /bookings/:id/review` */
export async function reviewBooking(
  bookingId: string,
  viewer: Viewer,
  input: z.output<typeof createReviewSchema>,
  clock: Clock,
): Promise<BookingDto> {
  const { row, role } = await loadForViewer(bookingId, viewer, clock);
  if (role !== 'DRIVER') throw forbidden('Only the driver can review this booking.');
  if (row.status !== 'COMPLETED' || !row.completedAt) {
    throw conflict('You can review a booking once it is completed.');
  }
  const now = clock.now();
  if (now >= reviewDeadline(row.completedAt)) {
    throw conflict(`Reviews are possible for ${REVIEW_WINDOW_DAYS} days after a booking.`);
  }
  try {
    await prisma.$transaction(async (tx) => {
      await tx.review.create({
        data: {
          bookingId,
          chargerId: row.charger.id,
          authorId: viewer.userId,
          rating: input.rating,
          comment: input.comment ?? null,
        },
      });
      await tx.notification.create({
        data: {
          userId: row.charger.hostId,
          type: 'REVIEW_RECEIVED',
          title: `New ${input.rating}★ review`,
          body: `${firstName(row.user.name)} reviewed ${row.charger.title}. You can reply once.`,
          bookingId,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('You have already reviewed this booking.');
    throw error;
  }
  return toBookingDto(await reload(bookingId), role, now);
}

/** `GET /chargers/:id/reviews`: published reviews, newest first. */
export async function chargerReviews(chargerId: string): Promise<ChargerReviewsDto> {
  const charger = await prisma.charger.findUnique({
    where: { id: chargerId },
    select: { id: true },
  });
  if (!charger) throw notFound('Charger not found');
  const where = { chargerId, status: 'PUBLISHED' as const };
  const [rows, counts] = await Promise.all([
    prisma.review.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 20,
      include: { author: { select: { name: true } } },
    }),
    prisma.review.groupBy({ by: ['rating'], where, _count: { _all: true } }),
  ]);
  const distribution: ChargerReviewsDto['distribution'] = [0, 0, 0, 0, 0];
  for (const c of counts) distribution[c.rating - 1] = c._count._all;
  const total = distribution.reduce((a, b) => a + b, 0);
  const sum = distribution.reduce((a, count, i) => a + count * (i + 1), 0);
  return {
    rating: total ? { average: Math.round((sum / total) * 10) / 10, count: total } : null,
    distribution,
    reviews: rows.map((r) => toReviewDto(r, r.author.name)),
  };
}

/** `POST /reviews/:id/reply`: the charger's host answers once. */
export async function replyToReview(
  reviewId: string,
  viewer: Viewer,
  reply: string,
  clock: Clock,
): Promise<ReviewDto> {
  const review = await prisma.review.findUnique({
    where: { id: reviewId },
    include: { charger: { select: { hostId: true } }, author: { select: { name: true } } },
  });
  if (!review || review.status !== 'PUBLISHED') throw notFound('Review not found');
  if (review.charger.hostId !== viewer.userId) {
    throw forbidden('Only the charger’s host can reply.');
  }
  // Conditional update: two parallel replies cannot both win.
  const { count } = await prisma.review.updateMany({
    where: { id: reviewId, hostReply: null },
    data: { hostReply: reply, hostRepliedAt: clock.now() },
  });
  if (count === 0) throw conflict('You have already replied to this review.');
  const updated = await prisma.review.findUniqueOrThrow({ where: { id: reviewId } });
  return toReviewDto(updated, review.author.name);
}
