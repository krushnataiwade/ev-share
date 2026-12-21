import {
  createVehicleSchema,
  deleteAccountSchema,
  idParamsSchema,
  updateProfileSchema,
  updateVehicleSchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import { sendOk } from '../../lib/http';
import { getAuth, requireAuth } from '../../middleware/auth';
import { clearRefreshCookie } from '../auth/auth.cookies';
import * as vehicles from '../vehicles/vehicles.service';
import * as users from './users.service';

/** Profile and vehicles of the signed-in user (`/users/me/...`). */
export function usersRouter(): Router {
  const router = Router();
  router.use('/users/me', requireAuth);

  router.patch('/users/me', async (req: Request, res: Response) => {
    const input = updateProfileSchema.parse(req.body);
    sendOk(res, await users.updateProfile(getAuth(req).userId, input));
  });

  router.delete('/users/me', async (req: Request, res: Response) => {
    const { password } = deleteAccountSchema.parse(req.body ?? {});
    await users.deleteAccount(getAuth(req).userId, password);
    clearRefreshCookie(res);
    res.status(204).end();
  });

  router.get('/users/me/vehicles', async (req: Request, res: Response) => {
    sendOk(res, await vehicles.listVehicles(getAuth(req).userId));
  });

  router.post('/users/me/vehicles', async (req: Request, res: Response) => {
    const input = createVehicleSchema.parse(req.body);
    sendOk(res, await vehicles.createVehicle(getAuth(req).userId, input), 201);
  });

  router.patch('/users/me/vehicles/:id', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const input = updateVehicleSchema.parse(req.body);
    sendOk(res, await vehicles.updateVehicle(getAuth(req).userId, id, input));
  });

  router.delete('/users/me/vehicles/:id', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    await vehicles.deleteVehicle(getAuth(req).userId, id);
    res.status(204).end();
  });

  return router;
}
