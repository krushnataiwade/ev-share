import {
  type ChargerSummaryDto,
  createReportSchema,
  createReviewSchema,
  idParamsSchema,
  type ReportDto,
  reviewReplySchema,
  uuidSchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import type { Clock } from '../../lib/clock';
import { notFound } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { getAuth, requireAuth } from '../../middleware/auth';
import { SUMMARY_SELECT, toSummary } from '../search/search.service';
import { chargerReviews, ratingSummaries, replyToReview, reviewBooking } from './reviews.service';
import { chargerScores } from './scores.service';

const chargerParamsSchema = z.object({ chargerId: uuidSchema });

const toReportDto = (row: {
  id: string;
  category: ReportDto['category'];
  description: string;
  status: ReportDto['status'];
  chargerId: string | null;
  bookingId: string | null;
  reviewId: string | null;
  resolutionNote: string | null;
  createdAt: Date;
}): ReportDto => ({
  id: row.id,
  category: row.category,
  description: row.description,
  status: row.status,
  chargerId: row.chargerId,
  bookingId: row.bookingId,
  reviewId: row.reviewId,
  resolutionNote: row.resolutionNote,
  createdAt: row.createdAt.toISOString(),
});

/** Reviews, favourite chargers and problem reports (Phase 7, PROJECT_CONTEXT §7.2). */
export function trustRouter(clock: Clock): Router {
  const router = Router();

  router.post('/bookings/:id/review', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const input = createReviewSchema.parse(req.body);
    sendOk(res, await reviewBooking(id, getAuth(req), input, clock), 201);
  });

  router.get('/chargers/:id/reviews', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await chargerReviews(id));
  });

  /** Reliability and availability confidence of a published charger, with every part explained. */
  router.get('/chargers/:id/scores', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const charger = await prisma.charger.findFirst({
      where: { id, status: 'ACTIVE', host: { status: 'ACTIVE' } },
      select: { id: true },
    });
    if (!charger) throw notFound('Charger not found');
    sendOk(res, (await chargerScores([id], clock.now())).get(id));
  });

  router.post('/reviews/:id/reply', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const { reply } = reviewReplySchema.parse(req.body);
    sendOk(res, await replyToReview(id, getAuth(req), reply, clock));
  });

  /** Saved chargers that still take bookings, newest first. */
  router.get('/favorites', requireAuth, async (req: Request, res: Response) => {
    const rows = await prisma.favorite.findMany({
      where: {
        userId: getAuth(req).userId,
        charger: { status: 'ACTIVE', host: { status: 'ACTIVE' } },
      },
      orderBy: { createdAt: 'desc' },
      select: { charger: { select: SUMMARY_SELECT } },
    });
    const ids = rows.map((r) => r.charger.id);
    const [ratings, scores] = await Promise.all([
      ratingSummaries(ids),
      chargerScores(ids, clock.now()),
    ]);
    const items: ChargerSummaryDto[] = rows.map((r) =>
      toSummary(r.charger, null, ratings.get(r.charger.id) ?? null, scores.get(r.charger.id)!),
    );
    sendOk(res, items);
  });

  router.put('/favorites/:chargerId', requireAuth, async (req: Request, res: Response) => {
    const { chargerId } = chargerParamsSchema.parse(req.params);
    const charger = await prisma.charger.findFirst({
      where: { id: chargerId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!charger) throw notFound('Charger not found');
    const userId = getAuth(req).userId;
    await prisma.favorite.upsert({
      where: { userId_chargerId: { userId, chargerId } },
      create: { userId, chargerId },
      update: {},
    });
    res.status(204).end();
  });

  router.delete('/favorites/:chargerId', requireAuth, async (req: Request, res: Response) => {
    const { chargerId } = chargerParamsSchema.parse(req.params);
    await prisma.favorite.deleteMany({ where: { userId: getAuth(req).userId, chargerId } });
    res.status(204).end();
  });

  /**
   * A problem report for the admins. A booking may be reported only by its driver or host;
   * the charger is filled in from the booking or review when not given.
   */
  router.post('/reports', requireAuth, async (req: Request, res: Response) => {
    const input = createReportSchema.parse(req.body);
    const viewer = getAuth(req);
    let chargerId = input.chargerId ?? null;

    if (input.bookingId) {
      const booking = await prisma.booking.findUnique({
        where: { id: input.bookingId },
        select: { userId: true, chargerId: true, charger: { select: { hostId: true } } },
      });
      if (!booking || ![booking.userId, booking.charger.hostId].includes(viewer.userId)) {
        throw notFound('Booking not found');
      }
      chargerId ??= booking.chargerId;
    }
    if (input.reviewId) {
      const review = await prisma.review.findUnique({
        where: { id: input.reviewId },
        select: { chargerId: true },
      });
      if (!review) throw notFound('Review not found');
      chargerId ??= review.chargerId;
    }
    if (chargerId) {
      const exists = await prisma.charger.findUnique({
        where: { id: chargerId },
        select: { id: true },
      });
      if (!exists) throw notFound('Charger not found');
    }

    const report = await prisma.report.create({
      data: {
        reporterId: viewer.userId,
        chargerId,
        bookingId: input.bookingId ?? null,
        reviewId: input.reviewId ?? null,
        category: input.category,
        description: input.description,
      },
    });
    sendOk(res, toReportDto(report), 201);
  });

  router.get('/reports/me', requireAuth, async (req: Request, res: Response) => {
    const rows = await prisma.report.findMany({
      where: { reporterId: getAuth(req).userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    sendOk(res, rows.map(toReportDto));
  });

  return router;
}

export { toReportDto };
