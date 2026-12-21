import { becomeHostSchema, idParamsSchema, updateHostProfileSchema } from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import type { Clock } from '../../lib/clock';
import { sendOk } from '../../lib/http';
import { getAuth, requireAuth, requireRole } from '../../middleware/auth';
import { listHostChargers } from '../chargers/chargers.service';
import { hostEarnings } from './earnings.service';
import * as hosts from './hosts.service';

/** Host profile (`/hosts/me`) and public host pages (`/hosts/:id`). */
export function hostsRouter(clock: Clock): Router {
  const router = Router();

  router.get(
    '/hosts/me/earnings',
    requireAuth,
    requireRole('HOST'),
    async (req: Request, res: Response) => {
      sendOk(res, await hostEarnings(getAuth(req).userId, clock.now()));
    },
  );

  router.post('/hosts/me', requireAuth, async (req: Request, res: Response) => {
    const input = becomeHostSchema.parse(req.body ?? {});
    sendOk(res, await hosts.becomeHost(getAuth(req).userId, input), 201);
  });

  router.get('/hosts/me', requireAuth, requireRole('HOST'), async (req: Request, res: Response) => {
    sendOk(res, await hosts.getMyHostProfile(getAuth(req).userId));
  });

  router.patch(
    '/hosts/me',
    requireAuth,
    requireRole('HOST'),
    async (req: Request, res: Response) => {
      const input = updateHostProfileSchema.parse(req.body);
      sendOk(res, await hosts.updateMyHostProfile(getAuth(req).userId, input));
    },
  );

  router.get(
    '/hosts/me/chargers',
    requireAuth,
    requireRole('HOST'),
    async (req: Request, res: Response) => {
      sendOk(res, await listHostChargers(getAuth(req).userId));
    },
  );

  router.get('/hosts/:id', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await hosts.getPublicHost(id));
  });

  return router;
}
