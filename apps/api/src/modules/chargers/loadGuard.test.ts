import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

// Monday 21 Dec 2026, 10:00 in India. The test charger (7.4 kW) is open 18:00–22:00 on weekdays.
const NOW = '2026-12-21T04:30:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_19 = '2026-12-21T13:30:00.000Z';
const MON_20 = '2026-12-21T14:30:00.000Z';
const MON_21 = '2026-12-21T15:30:00.000Z';
const MON_22 = '2026-12-21T16:30:00.000Z';

const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

/** 8 kW sanctioned, the home peaks at 2 kW between 19:00 and 21:00: 7.4 + 2 > 8, so it closes. */
const tightGuard = {
  sanctionedLoadKw: 8,
  homePeakKw: 2,
  busyStartMinute: 19 * 60,
  busyEndMinute: 21 * 60,
};

async function setup() {
  const host = await createHost(app);
  const charger = await createCharger(app, host.accessToken, {
    publish: true,
    overrides: { bookingMode: 'INSTANT' },
  });
  const driver = await createSignedInUser(app);
  return { host, charger, driver };
}

const putGuard = (token: string, chargerId: string, loadGuard: object | null) =>
  request(app).put(`/api/v1/chargers/${chargerId}/load-guard`).set(as(token)).send({ loadGuard });

const mondayWindows = async (chargerId: string) =>
  (
    await request(app).get(
      `/api/v1/chargers/${chargerId}/availability?from=2026-12-21T00:00:00Z&to=2026-12-22T00:00:00Z`,
    )
  ).body.data.windows;

describe('Load Guard', () => {
  it('closes the busy hours when the charger would pass the sanctioned load', async () => {
    const { host, charger, driver } = await setup();
    const saved = await putGuard(host.accessToken, charger.id, tightGuard);
    expect(saved.status).toBe(200);
    expect(saved.body.data.loadGuard).toEqual({ ...tightGuard, closes: true, headroomKw: -1.4 });

    expect(await mondayWindows(charger.id)).toEqual([
      { startAt: MON_18, endAt: MON_19 },
      { startAt: MON_21, endAt: MON_22 },
    ]);

    const refused = await request(app)
      .post('/api/v1/bookings')
      .set(as(driver.accessToken))
      .set('Idempotency-Key', 'load-guard-test-0001')
      .send({ chargerId: charger.id, startAt: MON_19, endAt: MON_20 });
    expect(refused.status).toBe(422);
    expect(refused.body.error.message).toMatch(/Load Guard/);
    expect(refused.body.error.details).toEqual([
      { path: 'startAt', message: 'Closed by Load Guard' },
    ]);

    const allowed = await request(app)
      .post('/api/v1/bookings')
      .set(as(driver.accessToken))
      .set('Idempotency-Key', 'load-guard-test-0002')
      .send({ chargerId: charger.id, startAt: MON_18, endAt: MON_19 });
    expect(allowed.status).toBe(201);
  });

  it('keeps the hours open when there is room, and can be turned off', async () => {
    const { host, charger } = await setup();
    const roomy = await putGuard(host.accessToken, charger.id, {
      ...tightGuard,
      sanctionedLoadKw: 10,
    });
    expect(roomy.body.data.loadGuard).toMatchObject({ closes: false, headroomKw: 0.6 });
    expect(await mondayWindows(charger.id)).toEqual([{ startAt: MON_18, endAt: MON_22 }]);

    await putGuard(host.accessToken, charger.id, tightGuard);
    const off = await putGuard(host.accessToken, charger.id, null);
    expect(off.status).toBe(200);
    expect(off.body.data.loadGuard).toBeNull();
    expect(await mondayWindows(charger.id)).toEqual([{ startAt: MON_18, endAt: MON_22 }]);
  });

  it('handles busy hours across midnight', async () => {
    const { host, charger } = await setup();
    // 21:30 → 06:00 closes the end of the evening window.
    await putGuard(host.accessToken, charger.id, {
      ...tightGuard,
      busyStartMinute: 21 * 60 + 30,
      busyEndMinute: 6 * 60,
    });
    expect(await mondayWindows(charger.id)).toEqual([
      { startAt: MON_18, endAt: '2026-12-21T16:00:00.000Z' },
    ]);
  });

  it('is private to the host and checks its input', async () => {
    const { host, charger, driver } = await setup();
    await putGuard(host.accessToken, charger.id, tightGuard);

    const asPublic = await request(app).get(`/api/v1/chargers/${charger.id}`);
    expect(asPublic.body.data.loadGuard).toBeNull();
    expect((await putGuard(driver.accessToken, charger.id, tightGuard)).status).toBe(403);

    const bad = await putGuard(host.accessToken, charger.id, {
      ...tightGuard,
      busyStartMinute: 19 * 60 + 10,
      busyEndMinute: 19 * 60 + 10,
    });
    expect(bad.status).toBe(400);
    const fields = bad.body.error.details.map((detail: { path: string }) => detail.path);
    expect(fields).toContain('loadGuard.busyStartMinute');
  });
});
