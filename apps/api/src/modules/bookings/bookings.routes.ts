import {
  accessFailureSchema,
  bookingListQuerySchema,
  bookingNoteSchema,
  checkInSchema,
  createBookingSchema,
  gatePassParamsSchema,
  hostBookingListQuerySchema,
  idempotencyKeySchema,
  idParamsSchema,
  startSessionSchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import type { Clock } from '../../lib/clock';
import { fieldError } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { getAuth, requireAuth, requireRole } from '../../middleware/auth';
import * as bookings from './bookings.service';
import * as checkIn from './checkIn.service';
import { getGatePass } from './gatePass';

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

  // Public: the guard at the society gate opens this without an account. The signature in
  // the link is the permission; the answer holds a first name and a vehicle number only.
  router.get('/gate-passes/:id/:signature', async (req: Request, res: Response) => {
    const { id, signature } = gatePassParamsSchema.parse(req.params);
    res.set('Cache-Control', 'no-store');
    sendOk(res, await getGatePass(id, signature, clock));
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

  // Check-in and the simulated charging session (§8.4, §13).
  router.post('/bookings/:id/pass', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await checkIn.issuePass(id, getAuth(req), clock));
  });

  router.post('/bookings/:id/check-in', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const input = checkInSchema.parse(req.body ?? {});
    sendOk(res, await checkIn.checkIn(id, getAuth(req), input, clock));
  });

  router.post('/bookings/:id/check-out', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await checkIn.checkOut(id, getAuth(req), clock));
  });

  router.post(
    '/bookings/:id/report-access-failure',
    requireAuth,
    async (req: Request, res: Response) => {
      const { id } = idParamsSchema.parse(req.params);
      const { note } = accessFailureSchema.parse(req.body ?? {});
      sendOk(res, await checkIn.reportAccessFailure(id, getAuth(req), note, clock));
    },
  );

  router.post('/bookings/:id/session', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const input = startSessionSchema.parse(req.body ?? {});
    sendOk(res, await checkIn.startCharging(id, getAuth(req), input, clock), 201);
  });

  router.post('/bookings/:id/session/stop', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await checkIn.stopCharging(id, getAuth(req), clock));
  });

  return router;
}
