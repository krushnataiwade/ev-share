import {
  bookingListQuerySchema,
  bookingNoteSchema,
  createBookingSchema,
  hostBookingListQuerySchema,
  idempotencyKeySchema,
  idParamsSchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import type { Clock } from '../../lib/clock';
import { fieldError } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { getAuth, requireAuth, requireRole } from '../../middleware/auth';
import * as bookings from './bookings.service';

/** Booking lifecycle for drivers and hosts (PROJECT_CONTEXT §7.2, §8). */
export function bookingsRouter(clock: Clock): Router {
  const router = Router();

  router.post('/bookings', requireAuth, async (req: Request, res: Response) => {
    const key = idempotencyKeySchema.safeParse(req.get('Idempotency-Key'));
    if (!key.success) {
      throw fieldError('Idempotency-Key', key.error.issues[0]?.message ?? 'Invalid key');
    }
    const input = createBookingSchema.parse(req.body);
    const result = await bookings.createBooking(getAuth(req), input, key.data, clock);
    sendOk(res, result.booking, result.created ? 201 : 200);
  });

  router.get('/bookings/me', requireAuth, async (req: Request, res: Response) => {
    const query = bookingListQuerySchema.parse(req.query);
    const { items, meta } = await bookings.listMyBookings(getAuth(req), query, clock);
    sendOk(res, items, 200, meta);
  });

  router.get(
    '/hosts/me/bookings',
    requireAuth,
    requireRole('HOST'),
    async (req: Request, res: Response) => {
      const query = hostBookingListQuerySchema.parse(req.query);
      const { items, meta } = await bookings.listHostBookings(getAuth(req), query, clock);
      sendOk(res, items, 200, meta);
    },
  );

  router.get('/bookings/:id', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await bookings.getBooking(id, getAuth(req), clock));
  });

  const respond = (answer: 'approve' | 'reject') =>
    router.post(`/bookings/:id/${answer}`, requireAuth, async (req: Request, res: Response) => {
      const { id } = idParamsSchema.parse(req.params);
      const { note } = bookingNoteSchema.parse(req.body ?? {});
      sendOk(res, await bookings.respondToRequest(id, getAuth(req), answer, note, clock));
    });
  respond('approve');
  respond('reject');

  router.post('/bookings/:id/cancel', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const { note } = bookingNoteSchema.parse(req.body ?? {});
    sendOk(res, await bookings.cancelBooking(id, getAuth(req), note, clock));
  });

  return router;
}
