import type { BookingDto, BookingPassDto, ChargerDto } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';
import { settleDueBookings } from './lifecycle';

// Monday 21 Dec 2026, 10:00 in India; the test charger is open 18:00–22:00 India time.
const NOW = '2026-12-21T04:30:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_19 = '2026-12-21T13:30:00.000Z';
const MON_22 = '2026-12-21T16:30:00.000Z';
const MINUTE = 60_000;
const minutesAfter = (iso: string, minutes: number) =>
  new Date(new Date(iso).getTime() + minutes * MINUTE).toISOString();

const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

type Signed = Awaited<ReturnType<typeof createSignedInUser>>;

const get = (token: string, path: string) => request(app).get(`/api/v1${path}`).set(as(token));
const post = (token: string, path: string, body: object = {}) =>
  request(app).post(`/api/v1${path}`).set(as(token)).send(body);

async function setup(overrides: Record<string, unknown> = {}) {
  const host = await createHost(app);
  const charger = await createCharger(app, host.accessToken, {
    publish: true,
    overrides: { bookingMode: 'INSTANT', ...overrides },
  });
  const driver = await createSignedInUser(app);
  return { host, charger, driver };
}

async function book(
  driver: Signed,
  charger: ChargerDto,
  startAt = MON_18,
  endAt = MON_19,
  vehicleId?: string,
): Promise<BookingDto> {
  const res = await post(driver.accessToken, '/bookings', {
    chargerId: charger.id,
    startAt,
    endAt,
    vehicleId,
  });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function openPass(driver: Signed, bookingId: string): Promise<BookingPassDto> {
  const res = await post(driver.accessToken, `/bookings/${bookingId}/pass`);
  expect(res.status).toBe(200);
  return res.body.data;
}

const typesFor = async (userId: string) =>
  (await prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })).map(
    (n) => n.type,
  );

describe('check-in pass', () => {
  it('opens 15 minutes before the start, for the driver only, and the host checks in by code', async () => {
    const { host, charger, driver } = await setup();
    const booking = await book(driver, charger);
    expect(booking).toMatchObject({
      checkInOpensAt: minutesAfter(MON_18, -15),
      checkInClosesAt: minutesAfter(MON_18, 15),
      checkedInAt: null,
      session: null,
    });

    const early = await post(driver.accessToken, `/bookings/${booking.id}/pass`);
    expect(early.status).toBe(422);
    expect(early.body.error.message).toBe('Check-in opens at Mon, 21 Dec, 5:45 pm.');

    clock.set(minutesAfter(MON_18, -10));
    expect((await post(host.accessToken, `/bookings/${booking.id}/pass`)).status).toBe(403);
    const pass = await openPass(driver, booking.id);
    expect(pass.token).toMatch(/^[\w-]{22}$/);
    expect(pass.code).toMatch(/^\d{6}$/);
    expect(pass.expiresAt).toBe(minutesAfter(MON_18, 15));

    // Only hashes are stored.
    const stored = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(JSON.stringify(stored)).not.toContain(pass.token);
    expect(JSON.stringify(stored)).not.toContain(pass.code);

    const wrongCode = pass.code === '000000' ? '111111' : '000000';
    const wrong = await post(host.accessToken, `/bookings/${booking.id}/check-in`, {
      code: wrongCode,
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.details).toEqual([
      { path: 'code', message: 'Wrong code. 4 tries left.' },
    ]);

    const ok = await post(host.accessToken, `/bookings/${booking.id}/check-in`, {
      code: pass.code,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({
      status: 'CHECKED_IN',
      checkedInAt: minutesAfter(MON_18, -10),
      viewerRole: 'HOST',
    });
    expect(ok.body.data.events.at(-1)).toMatchObject({
      fromStatus: 'CONFIRMED',
      toStatus: 'CHECKED_IN',
      actorType: 'HOST',
    });
    expect(await typesFor(driver.user.id)).toContain('BOOKING_CHECKED_IN');

    // Single use: the pass is consumed and the booking has moved on.
    const again = await post(driver.accessToken, `/bookings/${booking.id}/check-in`, {
      token: pass.token,
    });
    expect(again.status).toBe(409);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect([after.checkInTokenHash, after.checkInCodeHash]).toEqual([null, null]);
  });

  it('lets the driver check in with the QR link; a new pass replaces the old one', async () => {
    const { host, charger, driver } = await setup();
    const booking = await book(driver, charger);
    clock.set(MON_18);

    const none = await post(host.accessToken, `/bookings/${booking.id}/check-in`, {
      code: '123456',
    });
    expect(none.body.error.message).toBe(
      'There is no check-in pass yet. The driver opens it on their booking page.',
    );

    const first = await openPass(driver, booking.id);
    const second = await openPass(driver, booking.id);
    const stale = await post(driver.accessToken, `/bookings/${booking.id}/check-in`, {
      token: first.token,
    });
    expect(stale.status).toBe(422);
    expect(stale.body.error.message).toBe(
      'This pass is no longer valid. Ask the driver to open the pass again.',
    );

    const ok = await post(driver.accessToken, `/bookings/${booking.id}/check-in`, {
      token: second.token,
    });
    expect(ok.body.data).toMatchObject({ status: 'CHECKED_IN', viewerRole: 'DRIVER' });
    expect(await typesFor(host.user.id)).toEqual(['BOOKING_CONFIRMED', 'BOOKING_CHECKED_IN']);

    const stranger = await createSignedInUser(app);
    expect((await post(stranger.accessToken, `/bookings/${booking.id}/pass`)).status).toBe(404);
  });

  it('stops a pass after five wrong codes until the driver opens a new one', async () => {
    const { host, charger, driver } = await setup();
    const booking = await book(driver, charger);
    clock.set(MON_18);
    const pass = await openPass(driver, booking.id);
    const wrongCode = pass.code === '000000' ? '111111' : '000000';
    const attempt = (code: string) =>
      post(host.accessToken, `/bookings/${booking.id}/check-in`, { code });

    for (let i = 0; i < 4; i++) expect((await attempt(wrongCode)).status).toBe(400);
    const fifth = await attempt(wrongCode);
    expect(fifth.status).toBe(422);
    expect(fifth.body.error.message).toBe(
      'Too many wrong codes. Ask the driver to open a new pass.',
    );
    // Even the right code no longer works.
    expect((await attempt(pass.code)).body.error.message).toBe(
      'Too many wrong codes. Ask the driver to open a new pass.',
    );

    const fresh = await openPass(driver, booking.id);
    expect((await attempt(fresh.code)).body.data.status).toBe('CHECKED_IN');
  });

  it('closes when the grace period ends: the booking becomes a no-show', async () => {
    const { charger, driver } = await setup();
    const booking = await book(driver, charger);
    clock.set(minutesAfter(MON_18, 15));
    await openPass(driver, booking.id);

    clock.set(minutesAfter(MON_18, 16));
    const late = await post(driver.accessToken, `/bookings/${booking.id}/check-in`, {
      code: '123456',
    });
    expect(late.status).toBe(409);
    expect(late.body.error.message).toBe(
      'This booking is marked as a no-show, so this is no longer possible.',
    );
  });
});

describe('access failure', () => {
  it('cancels with ACCESS_FAILURE, not counted as a late driver cancellation', async () => {
    const { host, charger, driver } = await setup();
    const booking = await book(driver, charger);
    const report = (who: Signed, note: string) =>
      post(who.accessToken, `/bookings/${booking.id}/report-access-failure`, { note });

    expect((await report(driver, 'Gate was locked')).status).toBe(422); // before the window
    clock.set(minutesAfter(MON_18, 5));
    expect((await report(host, 'Gate was locked')).status).toBe(403);
    expect((await report(driver, 'no')).status).toBe(400);

    const res = await report(driver, 'Gate was locked and nobody answered');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: 'USER',
      cancellationReason: 'ACCESS_FAILURE',
      cancellationNote: 'Gate was locked and nobody answered',
      isLateCancellation: false,
      location: null,
    });
    const hostNotes = await prisma.notification.findMany({ where: { userId: host.user.id } });
    expect(hostNotes.at(-1)).toMatchObject({
      title: 'Driver could not reach the charger',
      body: expect.stringContaining('Gate was locked and nobody answered'),
    });
    // The admins get a report too (Phase 7).
    expect(await prisma.report.findMany()).toEqual([
      expect.objectContaining({
        reporterId: driver.user.id,
        chargerId: charger.id,
        bookingId: booking.id,
        category: 'NOT_ACCESSIBLE_ON_ARRIVAL',
        description: 'Gate was locked and nobody answered',
      }),
    ]);
  });
});

describe('simulated charging session', () => {
  it('runs a scooter session at 60×, stops at the target and checks out', async () => {
    // A household socket and a Vida VX2 Plus-like scooter: 3.4 kWh, 580 W charger.
    const { host, charger, driver } = await setup({
      connectorTypes: ['DOMESTIC_15A_SOCKET'],
      powerKw: 3.3,
      priceAmount: 1500,
    });
    const scooter = await prisma.vehicle.create({
      data: {
        userId: driver.user.id,
        nickname: 'Vida',
        batteryCapacityKwh: 3.4,
        maxAcKw: 0.58,
        connectorTypes: ['DOMESTIC_15A_SOCKET'],
      },
    });
    const booking = await book(driver, charger, MON_18, MON_22, scooter.id);
    expect(booking.estimatedAmount).toBe(6000); // 4 h × ₹15

    clock.set(MON_18);
    const levels = { startSocPct: 20, targetSocPct: 80, simulationSpeed: 60 };
    const early = await post(driver.accessToken, `/bookings/${booking.id}/session`, levels);
    expect(early.status).toBe(409);
    expect(early.body.error.message).toBe('Check in first.');

    const pass = await openPass(driver, booking.id);
    await post(driver.accessToken, `/bookings/${booking.id}/check-in`, { token: pass.token });
    expect((await post(host.accessToken, `/bookings/${booking.id}/session`, levels)).status).toBe(
      403,
    );

    const started = await post(driver.accessToken, `/bookings/${booking.id}/session`, levels);
    expect(started.status).toBe(201);
    expect(started.body.data.session).toMatchObject({
      status: 'ACTIVE',
      mode: 'SIMULATED',
      dataSource: 'SIMULATED',
      simulationSpeed: 60,
      assumedPowerKw: 0.58, // the scooter's charger limits the socket
      efficiency: 0.9,
      battery: { capacityKwh: 3.4, startSocPct: 20, targetSocPct: 80 },
      progress: { simulatedMinutes: 0, socPct: 20, amount: 6000 },
    });
    expect((await post(driver.accessToken, `/bookings/${booking.id}/session`, levels)).status).toBe(
      409,
    );

    clock.set(minutesAfter(MON_18, 1)); // one simulated hour
    const running = (await get(driver.accessToken, `/bookings/${booking.id}`)).body.data;
    expect(running.session).toMatchObject({
      status: 'ACTIVE',
      progress: { simulatedMinutes: 60, socPct: 35.4, energyFromGridKwh: 0.58 },
    });

    clock.set(minutesAfter(MON_18, 5)); // past the 3.9 simulated hours to 80 %
    const done = (await get(host.accessToken, `/bookings/${booking.id}`)).body.data;
    expect(done.status).toBe('CHECKED_IN');
    expect(done.session).toMatchObject({
      status: 'ENDED',
      endReason: 'TARGET_REACHED',
      progress: { socPct: 80, energyToBatteryKwh: 2.04, energyFromGridKwh: 2.267, amount: 6000 },
    });
    const row = await prisma.chargingSession.findUniqueOrThrow({
      where: { bookingId: booking.id },
    });
    expect(row.status).toBe('ENDED'); // written on read, not only shown
    expect(row.finalAmount).toBe(6000);

    const out = await post(driver.accessToken, `/bookings/${booking.id}/check-out`);
    expect(out.body.data).toMatchObject({
      status: 'COMPLETED',
      completedAt: minutesAfter(MON_18, 5),
      session: { endReason: 'TARGET_REACHED' },
    });
    expect(await typesFor(host.user.id)).toEqual([
      'BOOKING_CONFIRMED',
      'BOOKING_CHECKED_IN',
      'BOOKING_COMPLETED',
    ]);
    expect((await post(driver.accessToken, `/bookings/${booking.id}/check-out`)).status).toBe(409);
  });

  it('without a vehicle shows energy only, prices per kWh and stops when asked', async () => {
    const { charger, driver } = await setup({ pricingModel: 'PER_KWH', priceAmount: 1500 });
    const booking = await book(driver, charger);
    clock.set(MON_18);
    const pass = await openPass(driver, booking.id);
    await post(driver.accessToken, `/bookings/${booking.id}/check-in`, { token: pass.token });

    const withLevels = await post(driver.accessToken, `/bookings/${booking.id}/session`, {
      startSocPct: 20,
      targetSocPct: 80,
    });
    expect(withLevels.status).toBe(400);
    expect(withLevels.body.error.details[0].path).toBe('startSocPct');

    await post(driver.accessToken, `/bookings/${booking.id}/session`, {});
    clock.set(minutesAfter(MON_18, 30));
    const stopped = await post(driver.accessToken, `/bookings/${booking.id}/session/stop`);
    expect(stopped.status).toBe(200);
    expect(stopped.body.data).toMatchObject({ status: 'CHECKED_IN' });
    expect(stopped.body.data.session).toMatchObject({
      status: 'ENDED',
      endReason: 'USER_STOPPED',
      battery: null,
      // 7.4 kW for half an hour, ₹15 per kWh.
      progress: { simulatedMinutes: 30, energyFromGridKwh: 3.7, socPct: null, amount: 5550 },
    });
    expect((await post(driver.accessToken, `/bookings/${booking.id}/session/stop`)).status).toBe(
      409,
    );
  });

  it('ends a running session when the booking ends (sweeper)', async () => {
    const { charger, driver } = await setup({ pricingModel: 'PER_KWH', priceAmount: 1500 });
    const booking = await book(driver, charger);
    clock.set(MON_18);
    const pass = await openPass(driver, booking.id);
    await post(driver.accessToken, `/bookings/${booking.id}/check-in`, { token: pass.token });
    await post(driver.accessToken, `/bookings/${booking.id}/session`, {});

    expect(await settleDueBookings(new Date(MON_19))).toBe(1);
    const row = await prisma.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: { session: true },
    });
    expect(row.status).toBe('COMPLETED');
    expect(row.session).toMatchObject({
      status: 'ENDED',
      endReason: 'BOOKING_ENDED',
      finalAmount: 11100,
    });
    expect(row.session?.endedAt?.toISOString()).toBe(MON_19);
    expect(row.session?.finalEnergyFromGridKwh?.toNumber()).toBe(7.4);
  });
});
