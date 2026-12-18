import { chargingEstimateInputSchema, estimateCharging } from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import { sendOk } from '../../lib/http';

/** Charging cost & time estimates (PROJECT_CONTEXT §9): the shared pure function, public. */
export function estimatesRouter(): Router {
  const router = Router();

  router.post('/estimates/charging', (req: Request, res: Response) => {
    sendOk(res, estimateCharging(chargingEstimateInputSchema.parse(req.body)));
  });

  return router;
}
