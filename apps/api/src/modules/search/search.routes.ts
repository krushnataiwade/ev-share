import { chargerSearchQuerySchema } from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import type { Clock } from '../../lib/clock';
import { sendOk } from '../../lib/http';
import { searchChargers } from './search.service';

/** Public charger search. Mounted before the charger routes so `/chargers/:id` does not catch it. */
export function searchRouter(clock: Clock): Router {
  const router = Router();

  router.get('/chargers/search', async (req: Request, res: Response) => {
    const query = chargerSearchQuerySchema.parse(req.query);
    const { items, meta, truncated } = await searchChargers(query, clock.now());
    if (truncated) {
      req.log.warn({ query }, 'Charger search hit the candidate limit; results are incomplete');
    }
    sendOk(res, items, 200, meta);
  });

  return router;
}
