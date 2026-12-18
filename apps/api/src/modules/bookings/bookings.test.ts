import type { BookingDto, ChargerDto } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { isExclusionViolation } from '../../lib/dbErrors';
import { prisma } from '../../lib/prisma';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';
import { settleDueBookings } from './lifecycle';

// Monday 21 Dec 2026, 10:00 in India. The test charger is open Mon–Fri 18:00–22:00 India time
// (12:30–16:30 UTC).
const NOW = '2026-12-21T04:30:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_19 = '2026-12-21T13:30:00.000Z';
const MON_20 = '2026-12-21T14:30:00.000Z';
const MON_22 = '2026-12-21T16:30:00.000Z';
const TUE_18 = '2026-12-22T12:30:00.000Z';
const TUE_19 = '2026-12-22T13:30:00.000Z';
const MINUTE = 60_000;

const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

type Signed = Awaited<ReturnType<typeof createSignedInUser>>;

async function setup(bookingMode: 'INSTANT' | 'REQUEST' = 'INSTANT') {
  const host = await createHost(app);
  const charger = await createCharger(app, host.accessToken, {
    publish: true,
    overrides: { bookingMode },
  });
  const driver = await createSignedInUser(app);
  return { host, charger, driver };
}

function book(
  driver: Signed,
  charger: ChargerDto,
  startAt = MON_18,
  endAt = MON_19,
  extra: { vehicleId?: string; key?: string } = {},
) {
  const req = request(app).post('/api/v1/bookings').set(as(driver.accessToken));
  if (extra.key) req.set('Idempotency-Key', extra.key);
  return req.send({ chargerId: charger.id, startAt, endAt, vehicleId: extra.vehicleId });
}

const get = (token: string, path: string) => request(app).get(`/api/v1${path}`).set(as(token));
const post = (token: string, path: string, body: object = {}) =>
  request(app).post(`/api/v1${path}`).set(as(token)).send(body);

async function notificationsOf(userId: string) {
  return prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
}

describe('free slots', () => {
  it('lists the weekly hours ahead, minus bookings and blocks, without saying who booked', async () => {
    const { host, charger, driver } = await setup();
    const free = await request(app).get(`/api/v1/chargers/${charger.id}/availability`);
    expect(free.status).toBe(200);
    expect(free.body.data).toMatchObject({
      timezone: 'Asia/Kolkata',
      bookingMode: 'INSTANT',
      slotMinutes: 30,
      minBookingMinutes: 30,
      maxBookingMinutes: 480,
      from: '2026-12-21T05:00:00.000Z', // now + 30 min lead, on the grid
      to: '2026-12-28T05:00:00.000Z',
    });
    // Mon–Fri of this week (Mon 21 – Fri 25), then Mon 28 is outside the 7 days.
    expect(free.body.data.windows).toHaveLength(5);
    expect(free.body.data.windows[0]).toEqual({ startAt: MON_18, endAt: MON_22 });

    expect((await book(driver, charger, MON_19, MON_20)).status).toBe(201);
    await post(host.accessToken, `/chargers/${charger.id}/blocks`, {
      startAt: TUE_18,
      endAt: '2026-12-22T16:30:00Z',
      reason: 'Family visiting',
    });

    const after = await request(app).get(
      `/api/v1/chargers/${charger.id}/availability?from=2026-12-21T00:00:00Z&to=2026-12-23T00:00:00Z`,
    );
    expect(after.body.data.windows).toEqual([
      { startAt: MON_18, endAt: MON_19 },
      { startAt: MON_20, endAt: MON_22 },
    ]);
    expect(JSON.stringify(after.body)).not.toMatch(/Family|driver|userId/i);
  });

  it('answers 404 for drafts (except to their host) and caps a request at 14 days', async () => {
    const host = await createHost(app);
    const draft = await createCharger(app, host.accessToken);
    expect((await request(app).get(`/api/v1/chargers/${draft.id}/availability`)).status).toBe(404);
    expect((await get(host.accessToken, `/chargers/${draft.id}/availability`)).status).toBe(200);

    const { charger } = await setup();
    const res = await request(app).get(
      `/api/v1/chargers/${charger.id}/availability?to=2027-03-01T00:00:00Z`,
    );
    expect(res.body.data.to).toBe('2027-01-04T05:00:00.000Z');
  });
});

describe('POST /bookings', () => {
  it('confirms an instant booking with a price snapshot, the address and notifications', async () => {
    const { host, charger, driver } = await setup('INSTANT');
    const res = await book(driver, charger);

    expect(res.status).toBe(201);
    const booking = res.body.data as BookingDto;
    expect(booking).toMatchObject({
      status: 'CONFIRMED',
      startAt: MON_18,
      endAt: MON_19,
      pricingModel: 'PER_HOUR',
      unitPrice: 9000,
      estimatedAmount: 9000,
      currency: 'INR',
      hostRespondBy: null,
      respondedAt: NOW,
      viewerRole: 'DRIVER',
      driver: { id: driver.user.id, name: 'Test User' },
      charger: { id: charger.id, host: { displayName: 'Meera Host' }, timezone: 'Asia/Kolkata' },
      location: { addressLine: 'B-204, Green Meadows, Baner Road', postalCode: '411045' },
      events: [{ fromStatus: null, toStatus: 'CONFIRMED', actorType: 'USER' }],
    });

    const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(row.policySnapshot).toMatchObject({ graceMinutes: 15, lateCancelHours: 2 });
    expect(row.commissionPctSnapshot.toNumber()).toBe(10);

    expect((await notificationsOf(driver.user.id)).map((n) => n.title)).toEqual([
      'Booking confirmed',
    ]);
    const [hostNotice] = await notificationsOf(host.user.id);
    expect(hostNotice).toMatchObject({
      type: 'BOOKING_CONFIRMED',
      title: 'New booking',
      body: 'Test User booked Covered parking spot, Type 2, Mon, 21 Dec, 6:00 pm – 7:00 pm.',
      bookingId: booking.id,
    });

    // A later price change does not touch the booking.
    await request(app)
      .patch(`/api/v1/chargers/${charger.id}`)
      .set(as(host.accessToken))
      .send({ priceAmount: 20000 });
    const again = await get(driver.accessToken, `/bookings/${booking.id}`);
    expect(again.body.data.unitPrice).toBe(9000);
  });

  it('sends a request to the host and keeps the address back until it is accepted', async () => {
    const { host, charger, driver } = await setup('REQUEST');
    const res = await book(driver, charger);

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'PENDING',
      // 12 hours after the request, but at the latest 30 minutes before the start.
      hostRespondBy: '2026-12-21T12:00:00.000Z',
      respondedAt: null,
      location: null,
    });
    expect((await notificationsOf(host.user.id))[0]).toMatchObject({
      type: 'BOOKING_REQUESTED',
      title: 'New booking request',
    });
    expect(await notificationsOf(driver.user.id)).toEqual([]);

    const forbidden = await post(driver.accessToken, `/bookings/${res.body.data.id}/approve`);
    expect(forbidden.status).toBe(403);

    clock.advance(10 * MINUTE);
    const approved = await post(host.accessToken, `/bookings/${res.body.data.id}/approve`);
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({
      status: 'CONFIRMED',
      viewerRole: 'HOST',
      respondedAt: '2026-12-21T04:40:00.000Z',
    });
    const seen = await get(driver.accessToken, `/bookings/${res.body.data.id}`);
    expect(seen.body.data.location).toMatchObject({ postalCode: '411045' });
    expect((await notificationsOf(driver.user.id)).map((n) => n.title)).toEqual([
      'Request accepted',
    ]);
  });

  it('lets the host decline with a note, after which nothing else is possible', async () => {
    const { host, charger, driver } = await setup('REQUEST');
    const { id } = (await book(driver, charger)).body.data;

    const rejected = await post(host.accessToken, `/bookings/${id}/reject`, {
      note: 'Sorry, the car park is being painted.',
    });
    expect(rejected.body.data).toMatchObject({ status: 'REJECTED' });
    expect(rejected.body.data.events.at(-1)).toMatchObject({
      fromStatus: 'PENDING',
      toStatus: 'REJECTED',
      actorType: 'HOST',
      note: 'Sorry, the car park is being painted.',
    });
    expect((await notificationsOf(driver.user.id))[0]?.body).toContain(
      'Note: “Sorry, the car park is being painted.”',
    );

    const again = await post(host.accessToken, `/bookings/${id}/approve`);
    expect(again.status).toBe(409);
    expect(again.body.error).toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      message: 'This booking is declined, so this is no longer possible.',
    });
    // The slot is free again.
    expect((await book(driver, charger)).status).toBe(201);
  });

  it('checks the time against the grid, the charger limits, its hours and the lead time', async () => {
    const { host, charger, driver } = await setup();
    const offGrid = await book(driver, charger, '2026-12-21T12:45:00Z', '2026-12-21T13:20:00Z');
    expect(offGrid.status).toBe(400);
    expect(offGrid.body.error.details).toEqual([
      { path: 'startAt', message: 'Start on a 30-minute mark' },
      { path: 'endAt', message: 'End on a 30-minute mark' },
    ]);

    clock.set('2026-12-21T12:10:00Z'); // 17:40, only 20 minutes before 18:00
    const tooSoon = await book(driver, charger);
    expect(tooSoon.body.error.details).toEqual([
      { path: 'startAt', message: 'Book at least 30 minutes ahead' },
    ]);
    clock.set(NOW);

    const outside = await book(driver, charger, '2026-12-21T16:00:00Z', '2026-12-21T17:00:00Z');
    expect(outside.status).toBe(422);
    expect(outside.body.error.message).toMatch(/not open for all of this time/);

    const own = await book(host, charger);
    expect(own.status).toBe(422);
    expect(own.body.error.message).toBe('You cannot book your own charger.');

    const draft = await createCharger(app, host.accessToken);
    expect((await book(driver, draft)).body.error.details).toEqual([
      { path: 'chargerId', message: 'This charger is not taking bookings.' },
    ]);

    const end = await request(app)
      .post('/api/v1/bookings')
      .set(as(driver.accessToken))
      .send({ chargerId: charger.id, startAt: MON_19, endAt: MON_18 });
    expect(end.body.error.details).toEqual([
      { path: 'endAt', message: 'The end must be after the start' },
    ]);
  });

  it('accepts only the driver’s own car, with a connector that fits, and prices per kWh by it', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, {
      publish: true,
      overrides: { bookingMode: 'INSTANT', pricingModel: 'PER_KWH', priceAmount: 1500 },
    });
    const driver = await createSignedInUser(app);
    const other = await createSignedInUser(app);
    const car = (userId: string, connectorTypes: ('TYPE_2' | 'CCS2')[], maxAcKw = 3.3) =>
      prisma.vehicle.create({
        data: { userId, nickname: 'Nexon', batteryCapacityKwh: 30, maxAcKw, connectorTypes },
      });

    const othersCar = await car(other.user.id, ['TYPE_2']);
    const wrong = await book(driver, charger, MON_18, MON_19, { vehicleId: othersCar.id });
    expect(wrong.body.error.details).toEqual([
      { path: 'vehicleId', message: 'Choose one of your own cars.' },
    ]);

    const ccsOnly = await car(driver.user.id, ['CCS2']);
    const misfit = await book(driver, charger, MON_18, MON_19, { vehicleId: ccsOnly.id });
    expect(misfit.status).toBe(422);
    expect(misfit.body.error.message).toBe('This car has no connector that fits this charger.');

    const mine = await car(driver.user.id, ['TYPE_2']);
    const ok = await book(driver, charger, MON_18, MON_20, { vehicleId: mine.id });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({
      vehicle: { id: mine.id, nickname: 'Nexon' },
      pricingModel: 'PER_KWH',
      // At most 3.3 kW (the car's limit) × 2 h × ₹15.
      estimatedAmount: 9900,
    });
  });

  it('lets exactly one of 20 simultaneous requests for the same time succeed', async () => {
    const { charger } = await setup();
    const drivers = await Promise.all(Array.from({ length: 20 }, () => createSignedInUser(app)));
    // Overlapping, not identical, times: 18:00–19:00, 18:30–19:30, 18:00–20:00, ...
    const results = await Promise.all(
      drivers.map((driver, i) =>
        book(
          driver,
          charger,
          i % 2 === 0 ? MON_18 : '2026-12-21T13:00:00.000Z',
          i % 3 === 0 ? MON_20 : '2026-12-21T14:00:00.000Z',
        ),
      ),
    );

    const statuses = results.map((res) => res.status).sort();
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(19);
    for (const res of results.filter((r) => r.status === 409)) {
      expect(res.body.error.code).toBe('SLOT_UNAVAILABLE');
    }
    expect(await prisma.booking.count({ where: { chargerId: charger.id } })).toBe(1);
  });

  it('returns the first booking when a request is retried with the same Idempotency-Key', async () => {
    const { charger, driver } = await setup();
    const first = await book(driver, charger, MON_18, MON_19, { key: 'retry-key-0001' });
    const retry = await book(driver, charger, MON_18, MON_19, { key: 'retry-key-0001' });
    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.body.data.id).toBe(first.body.data.id);

    const parallel = await Promise.all([
      book(driver, charger, TUE_18, TUE_19, { key: 'retry-key-0002' }),
      book(driver, charger, TUE_18, TUE_19, { key: 'retry-key-0002' }),
    ]);
    expect(parallel.map((res) => res.status).sort()).toEqual([200, 201]);
    expect(parallel[0]?.body.data.id).toBe(parallel[1]?.body.data.id);
    expect(await prisma.booking.count()).toBe(2);

    const reused = await book(driver, charger, MON_19, MON_20, { key: 'retry-key-0001' });
    expect(reused.status).toBe(422);
    const bad = await book(driver, charger, MON_19, MON_20, { key: 'bad key' });
    expect(bad.body.error.details[0].path).toBe('Idempotency-Key');
  });
});

describe('database guard', () => {
  it('refuses overlapping active bookings even when the API is bypassed', async () => {
    const { charger, driver } = await setup();
    const row = (startAt: string, endAt: string, status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED') =>
      prisma.booking.create({
        data: {
          chargerId: charger.id,
          userId: driver.user.id,
          startAt: new Date(startAt),
          endAt: new Date(endAt),
          status,
          pricingModelSnapshot: 'PER_HOUR',
          unitPriceSnapshot: 9000,
          estimatedAmount: 9000,
          commissionPctSnapshot: 10,
          policySnapshot: {},
        },
      });

    await row(MON_18, MON_19);
    // Touching is fine; ranges are [start, end).
    await row(MON_19, MON_20);
    // A cancelled booking does not hold its time.
    await row(MON_18, MON_20, 'CANCELLED');
    const overlap = await row('2026-12-21T13:00:00Z', '2026-12-21T14:00:00Z').catch(
      (err: unknown) => err,
    );
    expect(isExclusionViolation(overlap)).toBe(true);
    await expect(row(MON_19, MON_18)).rejects.toThrow();
  });
});

describe('cancelling', () => {
  it('records who cancelled and whether it was late, and frees the time', async () => {
    const { host, charger, driver } = await setup();
    const early = (await book(driver, charger)).body.data;
    const cancelled = await post(driver.accessToken, `/bookings/${early.id}/cancel`, {
      note: 'Plans changed',
    });
    expect(cancelled.body.data).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: 'USER',
      cancellationReason: 'USER_CANCELLED',
      cancellationNote: 'Plans changed',
      isLateCancellation: false,
      cancelledAt: NOW,
      location: null,
    });
    expect((await notificationsOf(host.user.id)).at(-1)?.title).toBe('Booking cancelled');

    const second = (await book(driver, charger)).body.data;
    clock.set('2026-12-21T11:00:00Z'); // 16:30, 90 minutes before the start
    const late = await post(host.accessToken, `/bookings/${second.id}/cancel`);
    expect(late.body.data).toMatchObject({
      cancelledBy: 'HOST',
      cancellationReason: 'HOST_CANCELLED',
      isLateCancellation: true,
    });
    expect((await notificationsOf(driver.user.id)).at(-1)?.title).toBe(
      'Booking cancelled by the host',
    );
    expect((await post(driver.accessToken, `/bookings/${second.id}/cancel`)).status).toBe(409);
  });

  it('asks hosts to decline requests instead, and hides bookings from strangers', async () => {
    const { host, charger, driver } = await setup('REQUEST');
    const { id } = (await book(driver, charger)).body.data;
    const hostCancel = await post(host.accessToken, `/bookings/${id}/cancel`);
    expect(hostCancel.status).toBe(409);
    expect(hostCancel.body.error.message).toBe('Decline the request instead.');

    const stranger = await createSignedInUser(app);
    expect((await get(stranger.accessToken, `/bookings/${id}`)).status).toBe(404);
    expect((await post(stranger.accessToken, `/bookings/${id}/cancel`)).status).toBe(404);
    expect((await post(driver.accessToken, `/bookings/${id}/cancel`)).body.data.status).toBe(
      'CANCELLED',
    );
  });
});

describe('time-driven transitions', () => {
  it('expires an unanswered request when it is read after the deadline', async () => {
    const { host, charger, driver } = await setup('REQUEST');
    const { id } = (await book(driver, charger)).body.data;

    clock.set('2026-12-21T11:59:00Z');
    expect((await get(driver.accessToken, `/bookings/${id}`)).body.data.status).toBe('PENDING');
    clock.set('2026-12-21T12:00:00Z');
    const expired = await get(driver.accessToken, `/bookings/${id}`);
    expect(expired.body.data.status).toBe('EXPIRED');
    expect(expired.body.data.events.at(-1)).toMatchObject({
      fromStatus: 'PENDING',
      toStatus: 'EXPIRED',
      actorType: 'SYSTEM',
    });
    expect((await notificationsOf(driver.user.id)).map((n) => n.type)).toEqual(['BOOKING_EXPIRED']);
    expect((await post(host.accessToken, `/bookings/${id}/approve`)).status).toBe(409);
  });

  it('marks a missed booking as a no-show and completes a checked-in one (sweeper)', async () => {
    const { host, charger, driver } = await setup();
    const missed = (await book(driver, charger, MON_18, MON_19)).body.data;
    const visited = (await book(driver, charger, MON_19, MON_20)).body.data;
    // Check-in arrives in Phase 6; set it directly here.
    await prisma.booking.update({ where: { id: visited.id }, data: { status: 'CHECKED_IN' } });

    expect(await settleDueBookings(new Date('2026-12-21T12:45:00Z'))).toBe(0);
    expect(await settleDueBookings(new Date('2026-12-21T12:45:01Z'))).toBe(1);
    expect(await settleDueBookings(new Date(MON_20))).toBe(1);

    const rows = await prisma.booking.findMany({ orderBy: { startAt: 'asc' } });
    expect(rows.map((row) => [row.status, row.completedAt?.toISOString() ?? null])).toEqual([
      ['NO_SHOW', null],
      ['COMPLETED', MON_20],
    ]);
    expect((await notificationsOf(host.user.id)).map((n) => n.type)).toEqual([
      'BOOKING_CONFIRMED',
      'BOOKING_CONFIRMED',
      'NO_SHOW',
    ]);
    expect(missed.id).not.toBe(visited.id);
  });

  it('limits a driver after two no-shows in 30 days to one booking, sent as a request', async () => {
    const { host, charger, driver } = await setup('INSTANT');
    for (const day of ['2026-12-01', '2026-12-15']) {
      await prisma.booking.create({
        data: {
          chargerId: charger.id,
          userId: driver.user.id,
          startAt: new Date(`${day}T12:30:00Z`),
          endAt: new Date(`${day}T13:30:00Z`),
          status: 'NO_SHOW',
          pricingModelSnapshot: 'PER_HOUR',
          unitPriceSnapshot: 9000,
          estimatedAmount: 9000,
          commissionPctSnapshot: 10,
          policySnapshot: {},
        },
      });
    }

    const first = await book(driver, charger);
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe('PENDING');
    expect(first.body.data.events[0].note).toBe('Sent as a request (no-show limit)');
    expect((await notificationsOf(host.user.id))[0]?.type).toBe('BOOKING_REQUESTED');

    const second = await book(driver, charger, TUE_18, TUE_19);
    expect(second.status).toBe(422);
    expect(second.body.error.message).toBe(
      'After 2 missed bookings in 30 days you can hold one booking at a time, as a request, until 29 Dec 2026.',
    );
  });

  it('follows the booking policy stored in PlatformConfig', async () => {
    const { charger, driver } = await setup();
    await prisma.platformConfig.create({
      data: { key: 'booking.policy', value: { minLeadMinutes: 600 } },
    });
    const res = await book(driver, charger);
    expect(res.body.error.details).toEqual([
      { path: 'startAt', message: 'Book at least 600 minutes ahead' },
    ]);
  });
});

describe('booking lists', () => {
  it('splits a driver’s bookings into upcoming and past, and a host’s into three lists', async () => {
    const { host, charger, driver } = await setup('REQUEST');
    const pending = (await book(driver, charger, MON_18, MON_19)).body.data;
    const confirmed = (await book(driver, charger, TUE_18, TUE_19)).body.data;
    await post(host.accessToken, `/bookings/${confirmed.id}/approve`);
    const cancelled = (await book(driver, charger, MON_19, MON_20)).body.data;
    await post(driver.accessToken, `/bookings/${cancelled.id}/cancel`);

    const ids = (res: request.Response) => res.body.data.map((b: BookingDto) => b.id);
    const upcoming = await get(driver.accessToken, '/bookings/me');
    expect(ids(upcoming)).toEqual([pending.id, confirmed.id]);
    expect(upcoming.body.meta).toEqual({ page: 1, limit: 20, total: 2 });
    expect(ids(await get(driver.accessToken, '/bookings/me?scope=past'))).toEqual([cancelled.id]);

    expect(ids(await get(host.accessToken, '/hosts/me/bookings'))).toEqual([pending.id]);
    expect(ids(await get(host.accessToken, '/hosts/me/bookings?scope=upcoming'))).toEqual([
      confirmed.id,
    ]);
    const past = await get(host.accessToken, '/hosts/me/bookings?scope=past');
    expect(ids(past)).toEqual([cancelled.id]);
    expect(past.body.data[0].viewerRole).toBe('HOST');
    // Hosts see the driver's name, never their email or phone.
    expect(JSON.stringify(past.body)).not.toContain(driver.email);

    expect((await get(driver.accessToken, '/hosts/me/bookings')).status).toBe(403);
  });
});

describe('host blocks', () => {
  it('closes free time, refuses times with bookings, and can be removed', async () => {
    const { host, charger, driver } = await setup();
    await book(driver, charger, MON_18, MON_19);

    const clash = await post(host.accessToken, `/chargers/${charger.id}/blocks`, {
      startAt: MON_18,
      endAt: MON_22,
    });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('SLOT_UNAVAILABLE');

    const block = await post(host.accessToken, `/chargers/${charger.id}/blocks`, {
      startAt: MON_19,
      endAt: MON_22,
      reason: 'Repairs',
    });
    expect(block.status).toBe(201);
    expect((await book(driver, charger, MON_20, MON_22)).status).toBe(409);
    expect((await get(host.accessToken, `/chargers/${charger.id}/blocks`)).body.data).toEqual([
      expect.objectContaining({ startAt: MON_19, endAt: MON_22, reason: 'Repairs' }),
    ]);

    const offGrid = await post(host.accessToken, `/chargers/${charger.id}/blocks`, {
      startAt: '2026-12-22T12:40:00Z',
      endAt: TUE_19,
    });
    expect(offGrid.body.error.details).toEqual([
      { path: 'startAt', message: 'Start on a 30-minute mark' },
    ]);
    expect(
      (
        await post(driver.accessToken, `/chargers/${charger.id}/blocks`, {
          startAt: TUE_18,
          endAt: TUE_19,
        })
      ).status,
    ).toBe(403);

    const removed = await request(app)
      .delete(`/api/v1/chargers/${charger.id}/blocks/${block.body.data.id}`)
      .set(as(host.accessToken));
    expect(removed.status).toBe(204);
    expect((await book(driver, charger, MON_20, MON_22)).status).toBe(201);
  });
});

describe('notifications', () => {
  it('lists, counts and marks notifications as read, for their owner only', async () => {
    const { host, charger, driver } = await setup('REQUEST');
    await book(driver, charger, MON_18, MON_19);
    await book(driver, charger, TUE_18, TUE_19);

    const count = await get(host.accessToken, '/notifications/unread-count');
    expect(count.body.data).toEqual({ count: 2 });
    const list = await get(host.accessToken, '/notifications?unread=true');
    expect(list.body.meta.total).toBe(2);
    const [newest] = list.body.data;
    expect(newest).toMatchObject({ type: 'BOOKING_REQUESTED', readAt: null });

    expect((await post(driver.accessToken, `/notifications/${newest.id}/read`)).status).toBe(404);
    const read = await post(host.accessToken, `/notifications/${newest.id}/read`);
    expect(read.body.data.readAt).not.toBeNull();
    expect((await get(host.accessToken, '/notifications/unread-count')).body.data.count).toBe(1);

    expect((await post(host.accessToken, '/notifications/read-all')).body.data).toEqual({
      updated: 1,
    });
    expect((await get(host.accessToken, '/notifications?unread=true')).body.data).toEqual([]);
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
  });
});
