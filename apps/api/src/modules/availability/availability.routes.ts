import {
  availabilityBlockSchema,
  availabilityQuerySchema,
  idParamsSchema,
  uuidSchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import type { Clock } from '../../lib/clock';
import { sendOk } from '../../lib/http';
import { getAuth, optionalAuth, requireAuth } from '../../middleware/auth';
import * as availability from './availability.service';

const blockParamsSchema = z.object({ id: uuidSchema, blockId: uuidSchema });

/** Free slots (public) and host blocks. */
export function availabilityRouter(clock: Clock): Router {
  const router = Router();

  router.get('/chargers/:id/availability', optionalAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const query = availabilityQuerySchema.parse(req.query);
    sendOk(res, await availability.getFreeSlots(id, req.auth, query, clock));
  });

  router.get('/chargers/:id/blocks', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    sendOk(res, await availability.listBlocks(id, getAuth(req), clock));
  });

  router.post('/chargers/:id/blocks', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const input = availabilityBlockSchema.parse(req.body);
    sendOk(res, await availability.createBlock(id, getAuth(req), input, clock), 201);
  });

  router.delete(
    '/chargers/:id/blocks/:blockId',
    requireAuth,
    async (req: Request, res: Response) => {
      const { id, blockId } = blockParamsSchema.parse(req.params);
      await availability.deleteBlock(id, blockId, getAuth(req));
      res.status(204).end();
    },
  );

  return router;
}
