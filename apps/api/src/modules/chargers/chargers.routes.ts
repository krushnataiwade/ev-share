import {
  availabilityRulesSchema,
  createChargerSchema,
  idParamsSchema,
  MAX_CHARGER_IMAGES,
  MAX_IMAGE_BYTES,
  setLoadGuardSchema,
  updateChargerSchema,
  uuidSchema,
} from '@ev-share/shared';
import {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  Router,
} from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppError, fieldError } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { getAuth, optionalAuth, requireAuth, requireRole } from '../../middleware/auth';
import * as images from './charger-images.service';
import * as chargers from './chargers.service';

const imageParamsSchema = z.object({ id: uuidSchema, imageId: uuidSchema });

/**
 * Multipart `images` files, kept in memory (at most 8 × 5 MB) because each one is checked
 * and re-encoded before anything is written. Multer's errors become the standard envelope.
 */
function imageUpload(): RequestHandler {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      files: MAX_CHARGER_IMAGES,
      fields: 0,
      parts: MAX_CHARGER_IMAGES,
    },
  }).array('images', MAX_CHARGER_IMAGES);

  return (req: Request, res: Response, next: NextFunction) => {
    parse(req, res, (err: unknown) => {
      if (!(err instanceof multer.MulterError)) return next(err);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError(413, 'PAYLOAD_TOO_LARGE', 'Each photo must be 5 MB or smaller.', [
            { path: 'images', message: 'Each photo must be 5 MB or smaller' },
          ]),
        );
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_PART_COUNT') {
        return next(fieldError('images', `Upload at most ${MAX_CHARGER_IMAGES} photos at a time.`));
      }
      return next(
        fieldError('images', 'Send the photos as multipart form data in the "images" field.'),
      );
    });
  };
}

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

  router.put('/chargers/:id/load-guard', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const { loadGuard } = setLoadGuardSchema.parse(req.body);
    sendOk(res, await chargers.setLoadGuard(id, getAuth(req), loadGuard));
  });

  router.post(
    '/chargers/:id/images',
    requireAuth,
    imageUpload(),
    async (req: Request, res: Response) => {
      const { id } = idParamsSchema.parse(req.params);
      const files = Array.isArray(req.files) ? req.files : [];
      sendOk(res, await images.addImages(id, getAuth(req), files), 201);
    },
  );

  router.delete(
    '/chargers/:id/images/:imageId',
    requireAuth,
    async (req: Request, res: Response) => {
      const { id, imageId } = imageParamsSchema.parse(req.params);
      sendOk(res, await images.removeImage(id, imageId, getAuth(req)));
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
