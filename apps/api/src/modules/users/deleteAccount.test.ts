import type { BookingDto } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { createSignedInUser, signIn } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

const NOW = '2026-12-21T04:30:00.000Z';
const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

const remove = (token: string, password?: string) =>
  request(app)
    .delete('/api/v1/users/me')
    .set(as(token))
    .send(password === undefined ? {} : { password });

describe('DELETE /users/me', () => {
  it('needs the password, and refuses while a booking is open', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    const driver = await createSignedInUser(app);
    const booked = await request(app).post('/api/v1/bookings').set(as(driver.accessToken)).send({
      chargerId: charger.id,
      startAt: '2026-12-21T12:30:00.000Z',
      endAt: '2026-12-21T13:30:00.000Z',
    });
    expect(booked.status).toBe(201);

    expect((await remove(driver.accessToken)).status).toBe(400);
    expect((await remove(driver.accessToken, 'wrong-password')).status).toBe(400);
    const blocked = await remove(driver.accessToken, driver.password);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.message).toMatch(/1 open booking/);
    // The host is blocked by the same booking.
    expect((await remove(host.accessToken, host.password)).status).toBe(422);

    await request(app)
      .post(`/api/v1/bookings/${(booked.body.data as BookingDto).id}/cancel`)
      .set(as(driver.accessToken))
      .send({});
    expect((await remove(driver.accessToken, driver.password)).status).toBe(204);
  });

  it('removes personal data, keeps the records, and the account can never sign in again', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    await request(app)
      .put(`/api/v1/chargers/${charger.id}/load-guard`)
      .set(as(host.accessToken))
      .send({
        loadGuard: {
          sanctionedLoadKw: 5,
          homePeakKw: 2,
          busyStartMinute: 1080,
          busyEndMinute: 1320,
        },
      })
      .expect(200);

    const res = await remove(host.accessToken, host.password);
    expect(res.status).toBe(204);
    expect(String(res.headers['set-cookie'])).toMatch(/Expires=Thu, 01 Jan 1970/);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: host.user.id } });
    expect(user).toMatchObject({ name: 'Deleted user', phone: null, status: 'SUSPENDED' });
    expect(user.email).toBe(`deleted-${host.user.id}@deleted.invalid`);
    expect(await prisma.refreshToken.count({ where: { userId: host.user.id } })).toBe(0);

    const row = await prisma.charger.findUniqueOrThrow({ where: { id: charger.id } });
    expect(row).toMatchObject({
      addressLine: 'Removed',
      accessInstructions: null,
      status: 'INACTIVE',
      sanctionedLoadKw: null,
      homePeakKw: null,
      busyStartMinute: null,
      busyEndMinute: null,
    });
    expect(row.latitude.toString()).toBe(row.approxLatitude.toString());
    expect(
      (await prisma.hostProfile.findUniqueOrThrow({ where: { userId: host.user.id } })).displayName,
    ).toBe('Former host');

    await expect(signIn(app, host.email, host.password)).rejects.toThrow();
    // The old access token may live a few minutes, but its refresh is gone.
    const search = await request(app)
      .get('/api/v1/chargers/search')
      .query({ lat: charger.approxLatitude, lng: charger.approxLongitude });
    expect(search.body.data).toHaveLength(0);
  });
});
