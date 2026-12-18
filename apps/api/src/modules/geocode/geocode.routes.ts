import { geocodeQuerySchema } from '@ev-share/shared';
import { type Request, type RequestHandler, type Response, Router } from 'express';
import { sendOk } from '../../lib/http';
import type { Geocoder } from './geocoder';

/** `GET /geocode?q=`: address search for the discovery page, proxied to keep the provider's rules. */
export function geocodeRouter(geocoder: Geocoder, limiter: RequestHandler): Router {
  const router = Router();

  router.get('/geocode', limiter, async (req: Request, res: Response) => {
    const { q } = geocodeQuerySchema.parse(req.query);
    sendOk(res, await geocoder.search(q));
  });

  return router;
}
