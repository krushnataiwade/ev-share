import {
  meterCorrectionSchema,
  meterParamsSchema,
  meterUploadSchema,
  idParamsSchema,
} from '@ev-share/shared';
import { type NextFunction, type Request, type Response, Router } from 'express';
import multer from 'multer';
import type { Clock } from '../../lib/clock';
import { fieldError } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { getAuth, requireAuth } from '../../middleware/auth';
import * as meter from './meter.service';
import type { MeterReader } from './meterReader';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** One `photo` file (in memory, checked and re-encoded before it is stored). */
function photoUpload() {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
  }).single('photo');
  return (req: Request, res: Response, next: NextFunction) =>
    parse(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return next(fieldError('photo', 'The photo must be 5 MB or smaller'));
      }
      return next(
        fieldError('photo', 'Send one photo as multipart form data in the "photo" field.'),
      );
    });
}

/** Energy meter photos read by AI and checked by a person (driver or host, while checked in). */
export function meterRouter({ clock, reader }: { clock: Clock; reader: MeterReader | null }) {
  const router = Router();

  router.post(
    '/bookings/:id/meter-readings',
    requireAuth,
    photoUpload(),
    async (req: Request, res: Response) => {
      const { id } = idParamsSchema.parse(req.params);
      const { kind } = meterUploadSchema.parse(req.body ?? {});
      sendOk(res, await meter.addReading(id, getAuth(req), kind, req.file, reader, clock), 201);
    },
  );

  router.patch(
    '/bookings/:id/meter-readings/:kind',
    requireAuth,
    async (req: Request, res: Response) => {
      const { id, kind } = meterParamsSchema.parse(req.params);
      const { valueKwh } = meterCorrectionSchema.parse(req.body);
      sendOk(res, await meter.correctReading(id, getAuth(req), kind, valueKwh, clock));
    },
  );

  return router;
}
