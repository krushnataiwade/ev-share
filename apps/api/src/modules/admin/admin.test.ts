import type {
  AdminReportDto,
  AdminStatsDto,
  AuditLogDto,
  BookingDto,
  HostEarningsDto,
} from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { createSignedInUser, signIn } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

// Monday 21 Dec 2026, 10:00 in India; the test charger is open Mon–Fri 18:00–22:00 India time.
const NOW = '2026-12-21T04:30:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_19 = '2026-12-21T13:30:00.000Z';

const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

const api = (method: 'get' | 'patch' | 'post', path: string, token: string, body?: object) => {
  const req = request(app)[method](`/api/v1${path}`).set(as(token));
  return body ? req.send(body) : req;
};

async function setup() {
  const admin = await createSignedInUser(app, ['USER', 'ADMIN']);
  const host = await createHost(app);
  const charger = await createCharger(app, host.accessToken, { publish: true });
  const driver = await createSignedInUser(app);
  const booked = await api('post', '/bookings', driver.accessToken, {
    chargerId: charger.id,
    startAt: MON_18,
    endAt: MON_19,
  });
  expect(booked.status).toBe(201);
  return { admin, host, charger, driver, booking: booked.body.data as BookingDto };
}

describe('host earnings', () => {
  it('adds up completed bookings less commission, by month and by charger', async () => {
    const { host, charger, booking } = await setup();
    const before = (await api('get', '/hosts/me/earnings', host.accessToken)).body
      .data as HostEarningsDto;
    // The test charger takes requests, so the new booking waits for the host.
    expect(before).toMatchObject({ completedBookings: 0, pendingRequests: 1, netPaise: 0 });

    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: 'COMPLETED', completedAt: new Date(MON_19), checkedInAt: new Date(MON_18) },
    });
    const res = await api('get', '/hosts/me/earnings', host.accessToken);
    expect(res.status).toBe(200);
    const data = res.body.data as HostEarningsDto;
    const gross = booking.estimatedAmount;
    const pct = Number(
      (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).commissionPctSnapshot,
    );
    const commission = Math.round((gross * pct) / 100);
    expect(data).toMatchObject({
      completedBookings: 1,
      pendingRequests: 0,
      grossPaise: gross,
      commissionPaise: commission,
      netPaise: gross - commission,
    });
    expect(data.months).toHaveLength(6);
    expect(data.months.at(-1)).toMatchObject({ month: '2026-12', bookings: 1 });
    expect(data.chargers).toEqual([
      expect.objectContaining({ id: charger.id, completed: 1, netPaise: gross - commission }),
    ]);
  });

  it('is only for hosts', async () => {
    const { driver } = await setup();
    expect((await api('get', '/hosts/me/earnings', driver.accessToken)).status).toBe(403);
  });
});

describe('admin', () => {
  it('is closed to everyone but admins', async () => {
    const { host, driver } = await setup();
    expect((await request(app).get('/api/v1/admin/stats')).status).toBe(401);
    expect((await api('get', '/admin/stats', driver.accessToken)).status).toBe(403);
    expect((await api('get', '/admin/users', host.accessToken)).status).toBe(403);
  });

  it('shows platform numbers and finds users and chargers', async () => {
    const { admin, driver, charger } = await setup();
    const stats = (await api('get', '/admin/stats', admin.accessToken)).body.data as AdminStatsDto;
    expect(stats).toMatchObject({
      users: 3,
      hosts: 1,
      activeChargers: 1,
      bookings: { total: 1, upcoming: 1 },
      openReports: 0,
    });
    const users = await api(
      'get',
      `/admin/users?q=${driver.email.toUpperCase()}`,
      admin.accessToken,
    );
    expect(users.body.data).toEqual([expect.objectContaining({ id: driver.user.id, bookings: 1 })]);
    const chargers = await api('get', '/admin/chargers', admin.accessToken);
    expect(chargers.body.data[0]).toMatchObject({ id: charger.id, status: 'ACTIVE' });
  });

  it('suspends a user (signed out everywhere, audited) and refuses self or a reason-less change', async () => {
    const { admin, driver } = await setup();
    const path = `/admin/users/${driver.user.id}/status`;
    expect((await api('patch', path, admin.accessToken, { status: 'SUSPENDED' })).status).toBe(400);
    expect(
      (
        await api('patch', `/admin/users/${admin.user.id}/status`, admin.accessToken, {
          status: 'SUSPENDED',
          reason: 'Testing myself',
        })
      ).status,
    ).toBe(422);

    const res = await api('patch', path, admin.accessToken, {
      status: 'SUSPENDED',
      reason: 'Repeated no-shows and abuse',
    });
    expect(res.status).toBe(204);
    expect(
      await prisma.refreshToken.count({ where: { userId: driver.user.id, revokedAt: null } }),
    ).toBe(0);
    await expect(signIn(app, driver.email, driver.password)).rejects.toThrow();

    const log = (await api('get', '/admin/audit-logs', admin.accessToken)).body
      .data as AuditLogDto[];
    expect(log[0]).toMatchObject({
      action: 'USER_SUSPENDED',
      targetType: 'USER',
      targetId: driver.user.id,
      reason: 'Repeated no-shows and abuse',
    });
  });

  it('suspends a charger: hidden from search, upcoming bookings cancelled, then reinstated as unpublished', async () => {
    const { admin, charger, booking } = await setup();
    const res = await api('patch', `/admin/chargers/${charger.id}/status`, admin.accessToken, {
      status: 'SUSPENDED',
      reason: 'Unsafe wiring reported',
    });
    expect(res.status).toBe(204);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after).toMatchObject({ status: 'CANCELLED', cancellationReason: 'ADMIN_ACTION' });
    const search = await request(app).get('/api/v1/chargers/search').query({
      lat: charger.approxLatitude,
      lng: charger.approxLongitude,
    });
    expect(search.body.data).toHaveLength(0);

    const lifted = await api('patch', `/admin/chargers/${charger.id}/status`, admin.accessToken, {
      status: 'INACTIVE',
      reason: 'Host fixed the wiring',
    });
    expect(lifted.status).toBe(204);
    expect((await prisma.charger.findUniqueOrThrow({ where: { id: charger.id } })).status).toBe(
      'INACTIVE',
    );
    expect(await prisma.adminAuditLog.count()).toBe(2);
  });

  it('works through reports and hides a review', async () => {
    const { admin, driver, charger, booking } = await setup();
    const filed = await api('post', '/reports', driver.accessToken, {
      chargerId: charger.id,
      category: 'CHARGER_FAULT',
      description: 'The socket does not give power.',
    });
    expect(filed.status).toBe(201);
    const list = (await api('get', '/admin/reports', admin.accessToken)).body
      .data as AdminReportDto[];
    expect(list[0]).toMatchObject({ id: filed.body.data.id, chargerTitle: charger.title });

    const resolved = await api('patch', `/admin/reports/${list[0]!.id}`, admin.accessToken, {
      status: 'RESOLVED',
      note: 'Host replaced the socket.',
    });
    expect(resolved.status).toBe(204);
    expect((await api('get', '/admin/reports', admin.accessToken)).body.data).toHaveLength(0);
    expect(
      (await api('get', '/admin/reports?status=all', admin.accessToken)).body.data[0],
    ).toMatchObject({ status: 'RESOLVED', resolutionNote: 'Host replaced the socket.' });

    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: 'COMPLETED', completedAt: new Date(MON_19), checkedInAt: new Date(MON_18) },
    });
    clock.set(new Date(new Date(MON_19).getTime() + 60_000));
    const reviewed = await api('post', `/bookings/${booking.id}/review`, driver.accessToken, {
      rating: 1,
      comment: 'Rude host, avoid!!!',
    });
    const reviewId = reviewed.body.data.review.id as string;
    const hidden = await api('patch', `/admin/reviews/${reviewId}/status`, admin.accessToken, {
      status: 'HIDDEN',
      reason: 'Personal attack, not about the charger',
    });
    expect(hidden.status).toBe(204);
    const pub = await request(app).get(`/api/v1/chargers/${charger.id}/reviews`);
    expect(pub.body.data.reviews).toHaveLength(0);
    expect(await prisma.adminAuditLog.count()).toBe(2);
  });
});
