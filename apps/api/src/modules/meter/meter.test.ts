import { rm } from 'node:fs/promises';
import type { BookingDto } from '@ev-share/shared';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { localStorage } from '../../lib/storage';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';
import type { MeterReader } from './meterReader';

// Monday 21 Dec 2026; booking 18:00–20:00 India time on a 7.4 kW charger.
const BOOKED_AT = '2026-12-21T04:30:00.000Z';
const NOW = '2026-12-21T12:40:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_20 = '2026-12-21T14:30:00.000Z';

/** A fake AI: answers from a queue, so each test says what the "model" reads. */
const answers: { valueKwh: number | null; note: string | null }[] = [];
const fakeReader: MeterReader = {
  read: async () => {
    const next = answers.shift();
    if (!next) throw new Error('model unavailable');
    return next;
  },
};

const clock = fixedClock(NOW);
const app = createApp({ clock, meterReader: fakeReader });

beforeEach(async () => {
  clock.set(NOW);
  answers.length = 0;
  await resetDatabase();
  await rm(localStorage.root, { recursive: true, force: true });
});
afterAll(async () => {
  await rm(localStorage.root, { recursive: true, force: true });
  await prisma.$disconnect();
});

const photo = () =>
  sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 0, g: 0, b: 0 } } })
    .jpeg()
    .toBuffer();

async function checkedIn(overrides: Record<string, unknown> = {}) {
  const host = await createHost(app);
  const charger = await createCharger(app, host.accessToken, {
    publish: true,
    overrides: { bookingMode: 'INSTANT', pricingModel: 'PER_KWH', priceAmount: 1500, ...overrides },
  });
  const driver = await createSignedInUser(app);
  clock.set(BOOKED_AT);
  const booked = await request(app)
    .post('/api/v1/bookings')
    .set(as(driver.accessToken))
    .set('Idempotency-Key', 'meter-test-booking-01')
    .send({ chargerId: charger.id, startAt: MON_18, endAt: MON_20 });
  expect(booked.status).toBe(201);
  clock.set(NOW);
  // Check-in itself is covered by checkIn.test.ts.
  const bookingId = (booked.body.data as BookingDto).id;
  await prisma.booking.update({
    where: { id: bookingId },
    data: { status: 'CHECKED_IN', checkedInAt: new Date(MON_18) },
  });
  return { host, driver, bookingId };
}

const upload = async (token: string, bookingId: string, kind: string, name = 'meter.jpg') =>
  request(app)
    .post(`/api/v1/bookings/${bookingId}/meter-readings`)
    .set(as(token))
    .field('kind', kind)
    .attach('photo', await photo(), name);

const confirm = (token: string, bookingId: string, kind: string, valueKwh: number) =>
  request(app)
    .patch(`/api/v1/bookings/${bookingId}/meter-readings/${kind}`)
    .set(as(token))
    .send({ valueKwh });

describe('meter-photo billing', () => {
  it('reads both photos with AI, counts them once a person confirms, and bills real kWh', async () => {
    const { host, driver, bookingId } = await checkedIn();

    answers.push({ valueKwh: 1234.5, note: null });
    const start = await upload(driver.accessToken, bookingId, 'START');
    expect(start.status).toBe(201);
    const startMeter = (start.body.data as BookingDto).meter;
    expect(startMeter.start).toMatchObject({ valueKwh: 1234.5, aiValueKwh: 1234.5, readBy: 'AI' });
    expect(startMeter.start?.photoUrl).toMatch(/\.webp$/);
    expect(startMeter.energyKwh).toBeNull();

    answers.push({ valueKwh: 1240.9, note: null });
    await upload(host.accessToken, bookingId, 'END');
    // The AI's numbers alone never set a price.
    const unconfirmed = (await confirm(driver.accessToken, bookingId, 'START', 1234.5)).body.data;
    expect(unconfirmed.meter).toMatchObject({ energyKwh: null, amount: null });
    expect(unconfirmed.meter.warning).toMatch(/Check both readings/);

    // The host corrects a digit the AI misread.
    const done = await confirm(host.accessToken, bookingId, 'END', 1239.9);
    expect(done.status).toBe(200);
    expect(done.body.data.meter).toMatchObject({
      end: { valueKwh: 1239.9, aiValueKwh: 1240.9, readBy: 'PERSON' },
      energyKwh: 5.4,
      amount: 8100, // 5.4 kWh × ₹15
      warning: null,
    });
  });

  it('asks a person to type the number when the AI cannot read it', async () => {
    const { driver, bookingId } = await checkedIn();
    answers.push({ valueKwh: null, note: 'Display shows watts, not kWh' });
    const unreadable = await upload(driver.accessToken, bookingId, 'START');
    expect(unreadable.body.data.meter.start).toMatchObject({
      valueKwh: null,
      aiNote: 'Display shows watts, not kWh',
    });

    // The reader failing outright is not an error for the user either.
    const failed = await upload(driver.accessToken, bookingId, 'START');
    expect(failed.status).toBe(201);
    expect(failed.body.data.meter.start.aiNote).toMatch(/Type the number/);
    expect(await prisma.meterReading.count()).toBe(1);
  });

  it('flags readings that cannot be right', async () => {
    const { driver, bookingId } = await checkedIn();
    answers.push({ valueKwh: 100, note: null }, { valueKwh: 99, note: null });
    await upload(driver.accessToken, bookingId, 'START');
    await upload(driver.accessToken, bookingId, 'END');
    await confirm(driver.accessToken, bookingId, 'START', 100);
    const lower = (await confirm(driver.accessToken, bookingId, 'END', 99)).body.data.meter;
    expect(lower).toMatchObject({ energyKwh: null, amount: null });
    expect(lower.warning).toMatch(/lower than the start/);

    // 7.4 kW for 2 hours is about 14.8 kWh at most.
    const tooMuch = (await confirm(driver.accessToken, bookingId, 'END', 130)).body.data.meter;
    expect(tooMuch).toMatchObject({ energyKwh: 30, amount: null });
    expect(tooMuch.warning).toMatch(/more than this charger can give/);
  });

  it('only for the driver or host, while checked in, start before end, photos only', async () => {
    const { driver, bookingId } = await checkedIn();
    const stranger = await createSignedInUser(app);
    expect((await upload(stranger.accessToken, bookingId, 'START')).status).toBe(404);

    const endFirst = await upload(driver.accessToken, bookingId, 'END');
    expect(endFirst.status).toBe(422);
    expect(endFirst.body.error.message).toBe('Add the start reading first.');

    const notPhoto = await request(app)
      .post(`/api/v1/bookings/${bookingId}/meter-readings`)
      .set(as(driver.accessToken))
      .field('kind', 'START')
      .attach('photo', Buffer.from('hello'), 'meter.jpg');
    expect(notPhoto.status).toBe(400);
    expect(notPhoto.body.error.details[0].path).toBe('photo');

    expect((await confirm(driver.accessToken, bookingId, 'START', 5)).status).toBe(404);

    await prisma.booking.update({ where: { id: bookingId }, data: { status: 'CONFIRMED' } });
    const tooEarly = await upload(driver.accessToken, bookingId, 'START');
    expect(tooEarly.status).toBe(422);
    expect(tooEarly.body.error.message).toMatch(/only while the driver is checked in/);
  });

  it('shows no amount for per-hour chargers, only the energy', async () => {
    const { driver, bookingId } = await checkedIn({ pricingModel: 'PER_HOUR', priceAmount: 1500 });
    answers.push({ valueKwh: 10, note: null }, { valueKwh: 11.25, note: null });
    await upload(driver.accessToken, bookingId, 'START');
    await upload(driver.accessToken, bookingId, 'END');
    await confirm(driver.accessToken, bookingId, 'START', 10);
    const meter = (await confirm(driver.accessToken, bookingId, 'END', 11.25)).body.data.meter;
    expect(meter).toMatchObject({ energyKwh: 1.25, amount: null, warning: null });
  });
});
