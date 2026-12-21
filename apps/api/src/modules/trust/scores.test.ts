import type { BookingDto, ChargerDto, ChargerSummaryDto } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

// Monday 21 Dec 2026, 10:00 in India; the test charger is open Mon–Fri 18:00–22:00 India time.
const NOW = '2026-12-21T04:30:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_19 = '2026-12-21T13:30:00.000Z';
const DAY = 24 * 60 * 60_000;
const daysAgo = (days: number) => new Date(new Date(NOW).getTime() - days * DAY);

const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

/** One real booking through the API, then past copies with chosen outcomes. */
async function history(
  charger: ChargerDto,
  token: string,
  outcomes: { status: 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | 'NO_SHOW'; by?: 'HOST' | 'USER' }[],
) {
  const res = await request(app)
    .post('/api/v1/bookings')
    .set(as(token))
    .send({ chargerId: charger.id, startAt: MON_18, endAt: MON_19 });
  expect(res.status).toBe(201);
  const template = await prisma.booking.findUniqueOrThrow({
    where: { id: (res.body.data as BookingDto).id },
  });
  await prisma.booking.delete({ where: { id: template.id } });
  const { id: _id, policySnapshot, ...rest } = template;
  await prisma.booking.createMany({
    data: outcomes.map(({ status, by }, i) => ({
      ...rest,
      policySnapshot: policySnapshot as object,
      idempotencyKey: null,
      status,
      startAt: daysAgo(i + 2),
      endAt: new Date(daysAgo(i + 2).getTime() + 3_600_000),
      completedAt: status === 'COMPLETED' ? new Date(daysAgo(i + 2).getTime() + 3_600_000) : null,
      cancelledBy: by ?? null,
      cancellationReason:
        by === 'HOST' ? 'HOST_CANCELLED' : by === 'USER' ? 'USER_CANCELLED' : null,
    })),
  });
}

describe('charger scores', () => {
  it('marks a new charger "New" and explains availability without claiming it is live', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    await prisma.charger.update({
      where: { id: charger.id },
      data: { hostConfirmedAvailableAt: new Date(new Date(NOW).getTime() - 3 * 3_600_000) },
    });

    const res = await request(app).get(`/api/v1/chargers/${charger.id}/scores`);
    expect(res.status).toBe(200);
    expect(res.body.data.reliability).toMatchObject({ score: null, display: 'NEW', sampleSize: 0 });
    expect(res.body.data.availability).toEqual({
      level: 'HOST_CONFIRMED',
      label: 'Host confirmed availability 3 h ago',
    });
    expect(JSON.stringify(res.body.data)).not.toMatch(/online|live/i);

    await request(app).post(`/api/v1/chargers/${charger.id}/deactivate`).set(as(host.accessToken));
    const hidden = await request(app).get(`/api/v1/chargers/${charger.id}/scores`);
    expect(hidden.status).toBe(404);
  });

  it('counts only host-attributable failures, and a recent use counts as availability', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    const driver = await createSignedInUser(app);
    await history(charger, driver.accessToken, [
      { status: 'COMPLETED' },
      { status: 'COMPLETED' },
      { status: 'COMPLETED' },
      { status: 'CANCELLED', by: 'HOST' },
      { status: 'NO_SHOW' },
      { status: 'CANCELLED', by: 'USER' },
    ]);
    await prisma.charger.update({
      where: { id: charger.id },
      data: { hostConfirmedAvailableAt: daysAgo(3) },
    });

    const { reliability, availability } = (
      await request(app).get(`/api/v1/chargers/${charger.id}/scores`)
    ).body.data;
    // 3 completed + 1 host cancel; the driver's no-show and cancellation are not counted.
    expect(reliability).toMatchObject({ display: 'LIMITED', sampleSize: 4, completed: 3 });
    // fulfilment (4·0.75 + 5·0.8) / 9 = 0.778 → (0.778·0.5 + 0.2) / 0.7 = 84
    expect(reliability.score).toBe(84);
    expect(availability).toEqual({ level: 'RECENTLY_USED', label: 'Used successfully 1 day ago' });

    // An open fault report outranks everything and lowers fault-free.
    await prisma.report.create({
      data: {
        reporterId: driver.user.id,
        chargerId: charger.id,
        category: 'CHARGER_FAULT',
        description: 'Socket was loose and sparked.',
        createdAt: daysAgo(1),
      },
    });
    const after = (await request(app).get(`/api/v1/chargers/${charger.id}/scores`)).body.data;
    expect(after.availability.level).toBe('ISSUE_REPORTED');
    expect(after.reliability.score).toBeLessThan(84);
  });

  it('ranks search results by best match with a breakdown, and hides open safety reports', async () => {
    const host = await createHost(app);
    const near = await createCharger(app, host.accessToken, { publish: true });
    const other = await createCharger(app, host.accessToken, {
      publish: true,
      overrides: { title: 'Second charger in Baner' },
    });
    const driver = await createSignedInUser(app);
    await history(near, driver.accessToken, [{ status: 'COMPLETED' }]);

    const search = (sort: string) =>
      request(app).get('/api/v1/chargers/search').query({
        lat: near.approxLatitude,
        lng: near.approxLongitude,
        sort,
      });
    const res = await search('best');
    expect(res.status).toBe(200);
    const items = res.body.data as ChargerSummaryDto[];
    expect(items).toHaveLength(2);
    for (const [i, item] of items.entries()) {
      expect(item.match?.rank).toBe(i + 1);
      const sum = item.match!.factors.reduce((s, f) => s + f.points, 0);
      expect(Math.abs(sum - item.match!.score)).toBeLessThanOrEqual(1);
      expect(item.match!.explanation).toMatch(new RegExp(`^Ranked #${i + 1}: `));
    }
    // The distance sort carries scores too, but no match.
    const plain = (await search('distance')).body.data as ChargerSummaryDto[];
    expect(plain[0]?.match).toBeNull();
    expect(plain[0]?.reliability.display).toBe('NEW');

    await prisma.report.create({
      data: {
        reporterId: driver.user.id,
        chargerId: other.id,
        category: 'SAFETY',
        description: 'Exposed wiring near the socket.',
      },
    });
    const safe = (await search('best')).body.data as ChargerSummaryDto[];
    expect(safe.map((c) => c.id)).toEqual([near.id]);
  });
});
