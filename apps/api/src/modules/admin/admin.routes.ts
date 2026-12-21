import {
  adminChargerStatusSchema,
  type AdminChargerDto,
  adminListQuerySchema,
  type AdminReportDto,
  adminReportUpdateSchema,
  adminReviewStatusSchema,
  type AdminStatsDto,
  type AdminUserDto,
  adminUserStatusSchema,
  type AuditLogDto,
  idParamsSchema,
} from '@ev-share/shared';
import { type Request, type Response, Router } from 'express';
import type { Prisma } from '../../generated/prisma/client';
import type { Clock } from '../../lib/clock';
import { businessRule, notFound } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { getAuth, requireAuth, requireRole } from '../../middleware/auth';
import { cancelBooking } from '../bookings/bookings.service';
import { toReportDto } from '../trust/trust.routes';

type Tx = Prisma.TransactionClient;

/** Writes the audit entry in the same transaction as the change it records. */
const audit = (
  tx: Tx,
  adminId: string,
  entry: {
    action: string;
    targetType: string;
    targetId: string;
    reason?: string | null;
    details?: object;
  },
) => tx.adminAuditLog.create({ data: { adminId, ...entry, reason: entry.reason ?? null } });

const LIST_LIMIT = 50;

/** Admin panel API. Every route needs the ADMIN role; every change is audited. */
export function adminRouter(clock: Clock): Router {
  const router = Router();
  router.use('/admin', requireAuth, requireRole('ADMIN'));

  router.get('/admin/stats', async (_req: Request, res: Response) => {
    const now = clock.now();
    const [
      users,
      suspendedUsers,
      hosts,
      activeChargers,
      suspendedChargers,
      byStatus,
      upcoming,
      openReports,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { status: 'SUSPENDED' } }),
      prisma.hostProfile.count(),
      prisma.charger.count({ where: { status: 'ACTIVE' } }),
      prisma.charger.count({ where: { status: 'SUSPENDED' } }),
      prisma.booking.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.booking.count({
        where: { status: { in: ['PENDING', 'CONFIRMED'] }, endAt: { gt: now } },
      }),
      prisma.report.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
    ]);
    const count = (status: string) =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;
    const stats: AdminStatsDto = {
      users,
      suspendedUsers,
      hosts,
      activeChargers,
      suspendedChargers,
      bookings: {
        total: byStatus.reduce((sum, row) => sum + row._count._all, 0),
        completed: count('COMPLETED'),
        upcoming,
        cancelled: count('CANCELLED'),
      },
      openReports,
    };
    sendOk(res, stats);
  });

  router.get('/admin/users', async (req: Request, res: Response) => {
    const { q } = adminListQuerySchema.parse(req.query);
    const rows = await prisma.user.findMany({
      where: q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { name: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {},
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
      select: {
        id: true,
        name: true,
        email: true,
        roles: true,
        status: true,
        createdAt: true,
        _count: { select: { chargers: true, bookings: true } },
      },
    });
    const items: AdminUserDto[] = rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      roles: u.roles,
      status: u.status,
      chargers: u._count.chargers,
      bookings: u._count.bookings,
      createdAt: u.createdAt.toISOString(),
    }));
    sendOk(res, items);
  });

  /** Suspending signs the user out everywhere; their chargers drop out of search (host not ACTIVE). */
  router.patch('/admin/users/:id/status', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const { status, reason } = adminUserStatusSchema.parse(req.body);
    const adminId = getAuth(req).userId;
    if (id === adminId) throw businessRule('You cannot change your own account status.');
    const user = await prisma.user.findUnique({
      where: { id },
      select: { status: true, roles: true },
    });
    if (!user) throw notFound('User not found');
    if (user.roles.includes('ADMIN'))
      throw businessRule('Another administrator cannot be suspended here.');
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status } });
      if (status === 'SUSPENDED') {
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: clock.now() },
        });
      }
      await audit(tx, adminId, {
        action: status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REINSTATED',
        targetType: 'USER',
        targetId: id,
        reason,
        details: { from: user.status, to: status },
      });
    });
    res.status(204).end();
  });

  router.get('/admin/chargers', async (req: Request, res: Response) => {
    const { q } = adminListQuerySchema.parse(req.query);
    const rows = await prisma.charger.findMany({
      where: q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { city: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {},
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
      select: {
        id: true,
        title: true,
        city: true,
        status: true,
        createdAt: true,
        host: { select: { name: true, email: true } },
        _count: { select: { reports: { where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } } } },
      },
    });
    const items: AdminChargerDto[] = rows.map((c) => ({
      id: c.id,
      title: c.title,
      city: c.city,
      status: c.status,
      hostName: c.host.name,
      hostEmail: c.host.email,
      openReports: c._count.reports,
      createdAt: c.createdAt.toISOString(),
    }));
    sendOk(res, items);
  });

  /** Suspend: hidden at once and upcoming bookings cancelled (drivers told). Lift: back to unpublished. */
  router.patch('/admin/chargers/:id/status', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const { status, reason } = adminChargerStatusSchema.parse(req.body);
    const viewer = getAuth(req);
    const charger = await prisma.charger.findUnique({ where: { id }, select: { status: true } });
    if (!charger) throw notFound('Charger not found');
    if (status === 'INACTIVE' && charger.status !== 'SUSPENDED') {
      throw businessRule('Only a suspended charger can be reinstated.');
    }
    await prisma.$transaction(async (tx) => {
      await tx.charger.update({ where: { id }, data: { status } });
      await audit(tx, viewer.userId, {
        action: status === 'SUSPENDED' ? 'CHARGER_SUSPENDED' : 'CHARGER_REINSTATED',
        targetType: 'CHARGER',
        targetId: id,
        reason,
        details: { from: charger.status, to: status },
      });
    });
    if (status === 'SUSPENDED') {
      const upcoming = await prisma.booking.findMany({
        where: { chargerId: id, status: { in: ['PENDING', 'CONFIRMED'] } },
        select: { id: true },
      });
      for (const booking of upcoming) {
        await cancelBooking(booking.id, viewer, `Charger suspended: ${reason}`, clock);
      }
    }
    res.status(204).end();
  });

  router.get('/admin/reports', async (req: Request, res: Response) => {
    const open = req.query.status !== 'all';
    const rows = await prisma.report.findMany({
      where: open ? { status: { in: ['OPEN', 'UNDER_REVIEW'] } } : {},
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
      include: {
        reporter: { select: { name: true } },
        charger: { select: { title: true } },
        review: { select: { rating: true, comment: true } },
      },
    });
    const items: AdminReportDto[] = rows.map((r) => ({
      ...toReportDto(r),
      reporterName: r.reporter.name,
      chargerTitle: r.charger?.title ?? null,
      reviewText: r.review ? `${r.review.rating}★ ${r.review.comment ?? ''}`.trim() : null,
    }));
    sendOk(res, items);
  });

  router.patch('/admin/reports/:id', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const { status, note } = adminReportUpdateSchema.parse(req.body);
    const adminId = getAuth(req).userId;
    const report = await prisma.report.findUnique({ where: { id }, select: { status: true } });
    if (!report) throw notFound('Report not found');
    const closing = status === 'RESOLVED' || status === 'DISMISSED';
    await prisma.$transaction(async (tx) => {
      await tx.report.update({
        where: { id },
        data: {
          status,
          resolutionNote: note ?? null,
          resolvedById: closing ? adminId : null,
          resolvedAt: closing ? clock.now() : null,
        },
      });
      await audit(tx, adminId, {
        action: `REPORT_${status}`,
        targetType: 'REPORT',
        targetId: id,
        reason: note ?? null,
        details: { from: report.status, to: status },
      });
    });
    res.status(204).end();
  });

  router.patch('/admin/reviews/:id/status', async (req: Request, res: Response) => {
    const { id } = idParamsSchema.parse(req.params);
    const { status, reason } = adminReviewStatusSchema.parse(req.body);
    const adminId = getAuth(req).userId;
    const review = await prisma.review.findUnique({ where: { id }, select: { status: true } });
    if (!review) throw notFound('Review not found');
    await prisma.$transaction(async (tx) => {
      await tx.review.update({ where: { id }, data: { status } });
      await audit(tx, adminId, {
        action: status === 'HIDDEN' ? 'REVIEW_HIDDEN' : 'REVIEW_PUBLISHED',
        targetType: 'REVIEW',
        targetId: id,
        reason,
        details: { from: review.status, to: status },
      });
    });
    res.status(204).end();
  });

  router.get('/admin/audit-logs', async (_req: Request, res: Response) => {
    const rows = await prisma.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { admin: { select: { name: true } } },
    });
    const items: AuditLogDto[] = rows.map((row) => ({
      id: row.id,
      adminName: row.admin.name,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      createdAt: row.createdAt.toISOString(),
    }));
    sendOk(res, items);
  });

  return router;
}
