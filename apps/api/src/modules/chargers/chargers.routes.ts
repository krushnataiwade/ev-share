import {
  availabilityRulesSchema,
  createChargerSchema,
  idParamsSchema,
  updateChargerSchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import { sendOk } from '../../lib/http';
import { getAuth, optionalAuth, requireAuth, requireRole } from '../../middleware/auth';
import * as chargers from './chargers.service';

/** Charger listings: create/edit by hosts, public read of active chargers. */
export function chargersRouter(): Router {
  const router = Router();

  router.post(
    '/chargers',
    requireAuth,
    requireRole('HOST'),
    async (req: Request, res: Response) => {
      const input = createChargerSchema.parse(req.body);
      sendOk(res, await chargers.createCharger(getAuth(req).userId, input), 201);
    },
  );

  router.get('/chargers/:id', optionalAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await chargers.getCharger(id, req.auth));
  });

  router.patch('/chargers/:id', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const input = updateChargerSchema.parse(req.body);
    sendOk(res, await chargers.updateCharger(id, getAuth(req), input));
  });

  router.put(
    '/chargers/:id/availability-rules',
    requireAuth,
    async (req: Request, res: Response) => {
      const { id } = idParamsSchema.parse(req.params);
      const { rules } = availabilityRulesSchema.parse(req.body);
      sendOk(res, await chargers.setAvailabilityRules(id, getAuth(req), rules));
    },
  );

  const action = (path: string, run: typeof chargers.publishCharger) =>
    router.post(`/chargers/:id/${path}`, requireAuth, async (req: Request, res: Response) => {
      const { id } = idParamsSchema.parse(req.params);
      sendOk(res, await run(id, getAuth(req)));
    });
  action('publish', chargers.publishCharger);
  action('deactivate', chargers.deactivateCharger);
  action('confirm-availability', chargers.confirmAvailability);

  return router;
}
