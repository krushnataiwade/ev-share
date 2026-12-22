import type { BookingDto } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

// Monday 21 Dec 2026, 10:00 in India; booking 18:00–19:00 India time.
const NOW = '2026-12-21T04:30:00.000Z';
const MON_1745 = '2026-12-21T12:15:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_19 = '2026-12-21T13:30:00.000Z';

const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

async function bookedWithVehicle() {
  const host = await createHost(app, 'Meera Kulkarni');
  const charger = await createCharger(app, host.accessToken, {
    publish: true,
    overrides: { bookingMode: 'INSTANT' },
  });
  const driver = await createSignedInUser(app);
  await prisma.user.update({ where: { id: driver.user.id }, data: { name: 'Rohan Deshmukh' } });
  const vehicle = await request(app)
    .post('/api/v1/users/me/vehicles')
    .set(as(driver.accessToken))
    .send({
      nickname: 'My scooter',
      make: 'Vida',
      model: 'VX2 Plus',
      registrationNumber: 'mh 12 ab 1234',
      batteryCapacityKwh: 3.4,
      maxAcKw: 0.6,
      connectorTypes: ['TYPE_2'],
    });
  expect(vehicle.status).toBe(201);
  expect(vehicle.body.data.registrationNumber).toBe('MH 12 AB 1234');

  const res = await request(app)
    .post('/api/v1/bookings')
    .set(as(driver.accessToken))
    .set('Idempotency-Key', 'gate-pass-test-0001')
    .send({
      chargerId: charger.id,
      startAt: MON_18,
      endAt: MON_19,
      vehicleId: vehicle.body.data.id,
    });
  expect(res.status).toBe(201);
  return { host, driver, booking: res.body.data as BookingDto };
}

const openGatePass = (path: string) =>
  request(app).get(`/api/v1/gate-passes${path.replace(/^\/gate/, '')}`);

describe('society gate pass', () => {
  it('gives the driver and host a signed link the guard opens without signing in', async () => {
    const { host, booking } = await bookedWithVehicle();
    expect(booking.gatePassPath).toMatch(new RegExp(`^/gate/${booking.id}/[\\w-]{22}$`));
    const asHost = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set(as(host.accessToken));
    expect(asHost.body.data.gatePassPath).toBe(booking.gatePassPath);

    const early = await openGatePass(booking.gatePassPath!);
    expect(early.status).toBe(200);
    expect(early.headers['cache-control']).toBe('no-store');
    expect(early.body.data).toMatchObject({
      status: 'UPCOMING',
      driverFirstName: 'Rohan',
      hostName: 'Meera Kulkarni',
      vehicle: 'Vida VX2 Plus',
      registrationNumber: 'MH 12 AB 1234',
      locality: 'Baner',
      validFrom: MON_1745,
      validUntil: MON_19,
    });
    // A guard needs no address, surname, phone or email.
    expect(JSON.stringify(early.body)).not.toMatch(/Deshmukh|B-204|411045|@example/);

    clock.set(MON_1745);
    expect((await openGatePass(booking.gatePassPath!)).body.data.status).toBe('VALID_NOW');
    clock.set(MON_19);
    expect((await openGatePass(booking.gatePassPath!)).body.data.status).toBe('EXPIRED');
  });

  it('refuses a made-up link and says "not valid" once the booking is cancelled', async () => {
    const { driver, booking } = await bookedWithVehicle();
    const forged = `/gate/${booking.id}/${'A'.repeat(22)}`;
    expect((await openGatePass(forged)).status).toBe(404);
    expect((await openGatePass(`/gate/${booking.id}/short`)).status).toBe(400);

    const cancelled = await request(app)
      .post(`/api/v1/bookings/${booking.id}/cancel`)
      .set(as(driver.accessToken))
      .send({});
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.gatePassPath).toBeNull();
    expect((await openGatePass(booking.gatePassPath!)).body.data.status).toBe('NOT_VALID');
  });
});
