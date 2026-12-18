import {
  idParamsSchema,
  type NotificationDto,
  notificationListQuerySchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import { notFound } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { getAuth, requireAuth } from '../../middleware/auth';

const toDto = (row: {
  id: string;
  type: NotificationDto['type'];
  title: string;
  body: string;
  bookingId: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDto => ({
  ...row,
  readAt: row.readAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

/** In-app notifications of the signed-in user (newest first). */
export function notificationsRouter(): Router {
  const router = Router();

  router.get('/notifications', requireAuth, async (req: Request, res: Response) => {
    const { unread, page, limit } = notificationListQuerySchema.parse(req.query);
    const where = { userId: getAuth(req).userId, ...(unread === 'true' && { readAt: null }) };
    const [rows, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.notification.count({ where }),
    ]);
    sendOk(res, rows.map(toDto), 200, { page, limit, total });
  });

  router.get('/notifications/unread-count', requireAuth, async (req: Request, res: Response) => {
    const count = await prisma.notification.count({
      where: { userId: getAuth(req).userId, readAt: null },
    });
    sendOk(res, { count });
  });

  router.post('/notifications/read-all', requireAuth, async (req: Request, res: Response) => {
    const { count } = await prisma.notification.updateMany({
      where: { userId: getAuth(req).userId, readAt: null },
      data: { readAt: new Date() },
    });
    sendOk(res, { updated: count });
  });

  router.post('/notifications/:id/read', requireAuth, async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const userId = getAuth(req).userId;
    const row = await prisma.notification.findFirst({ where: { id, userId } });
    if (!row) throw notFound('Notification not found');
    const updated = row.readAt
      ? row
      : await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    sendOk(res, toDto(updated));
  });

  return router;
}
