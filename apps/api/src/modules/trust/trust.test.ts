import type { BookingDto, ChargerDto, ChargerReviewsDto } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { fixedClock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';
import { createSignedInUser, createUser, signIn } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

// Monday 21 Dec 2026, 10:00 in India; the test charger is open Mon–Fri 18:00–22:00 India time.
const NOW = '2026-12-21T04:30:00.000Z';
const MON_18 = '2026-12-21T12:30:00.000Z';
const MON_19 = '2026-12-21T13:30:00.000Z';
const DAY = 24 * 60 * 60_000;

const clock = fixedClock(NOW);
const app = createApp({ clock });

beforeEach(async () => {
  clock.set(NOW);
  await resetDatabase();
});
afterAll(() => prisma.$disconnect());

const get = (path: string, token?: string) => {
  const req = request(app).get(`/api/v1${path}`);
  return token ? req.set(as(token)) : req;
};
const send = (method: 'post' | 'put' | 'delete', path: string, token: string, body: object = {}) =>
  request(app)[method](`/api/v1${path}`).set(as(token)).send(body);

async function setup() {
  const host = await createHost(app);
  const charger = await createCharger(app, host.accessToken, { publish: true });
  const created = await createUser({ name: 'Arjun Mehta' });
  const driver = { ...created, ...(await signIn(app, created.email, created.password)) };
  return { host, charger, driver };
}

/** A booking that ended now: reviews are about eligibility, not the lifecycle. */
async function completedBooking(driverToken: string, charger: ChargerDto) {
  const res = await send('post', '/bookings', driverToken, {
    chargerId: charger.id,
    startAt: MON_18,
    endAt: MON_19,
  });
  expect(res.status).toBe(201);
  const id = (res.body.data as BookingDto).id;
  clock.set(new Date(new Date(MON_19).getTime() + 60_000));
  await prisma.booking.update({
    where: { id },
    data: { status: 'COMPLETED', completedAt: new Date(MON_19), checkedInAt: new Date(MON_18) },
  });
  return id;
}

describe('reviews', () => {
  it('lets the driver review a completed booking once, and tells the host', async () => {
    const { host, charger, driver } = await setup();
    const id = await completedBooking(driver.accessToken, charger);

    const before = await get(`/bookings/${id}`, driver.accessToken);
    expect(before.body.data).toMatchObject({ canReview: true, review: null });
    const hostView = await get(`/bookings/${id}`, host.accessToken);
    expect(hostView.body.data.canReview).toBe(false);

    expect(
      (await send('post', `/bookings/${id}/review`, driver.accessToken, { rating: 0 })).status,
    ).toBe(400);
    expect(
      (await send('post', `/bookings/${id}/review`, host.accessToken, { rating: 5 })).status,
    ).toBe(403);

    const res = await send('post', `/bookings/${id}/review`, driver.accessToken, {
      rating: 4,
      comment: 'Easy to find, socket worked well.',
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      canReview: false,
      review: { rating: 4, comment: 'Easy to find, socket worked well.', authorName: 'Arjun' },
    });

    const again = await send('post', `/bookings/${id}/review`, driver.accessToken, { rating: 1 });
    expect(again.status).toBe(409);

    const notes = await prisma.notification.findMany({
      where: { userId: host.user.id, type: 'REVIEW_RECEIVED' },
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]?.title).toBe('New 4★ review');
  });

  it('refuses reviews before completion and after 14 days', async () => {
    const { charger, driver } = await setup();
    const booked = await send('post', '/bookings', driver.accessToken, {
      chargerId: charger.id,
      startAt: MON_18,
      endAt: MON_19,
    });
    const confirmed = (booked.body.data as BookingDto).id;
    expect(
      (await send('post', `/bookings/${confirmed}/review`, driver.accessToken, { rating: 5 }))
        .status,
    ).toBe(409);

    await prisma.booking.delete({ where: { id: confirmed } });
    const id = await completedBooking(driver.accessToken, charger);
    clock.advance(14 * DAY);
    const late = await send('post', `/bookings/${id}/review`, driver.accessToken, { rating: 5 });
    expect(late.status).toBe(409);
    expect((await get(`/bookings/${id}`, driver.accessToken)).body.data.canReview).toBe(false);
  });

  it('shows published reviews publicly with first names, a summary, and the host’s single reply', async () => {
    const { host, charger, driver } = await setup();
    const id = await completedBooking(driver.accessToken, charger);
    const created = await send('post', `/bookings/${id}/review`, driver.accessToken, { rating: 5 });
    const reviewId = (created.body.data as BookingDto).review!.id;

    const stranger = await createSignedInUser(app);
    expect(
      (await send('post', `/reviews/${reviewId}/reply`, stranger.accessToken, { reply: 'Hi' }))
        .status,
    ).toBe(403);
    const reply = await send('post', `/reviews/${reviewId}/reply`, host.accessToken, {
      reply: 'Thank you!',
    });
    expect(reply.status).toBe(200);
    expect(reply.body.data).toMatchObject({ hostReply: 'Thank you!' });
    expect(
      (await send('post', `/reviews/${reviewId}/reply`, host.accessToken, { reply: 'Again' }))
        .status,
    ).toBe(409);

    const list = await get(`/chargers/${charger.id}/reviews`);
    const data = list.body.data as ChargerReviewsDto;
    expect(data.rating).toEqual({ average: 5, count: 1 });
    expect(data.distribution).toEqual([0, 0, 0, 0, 1]);
    expect(data.reviews[0]).toMatchObject({ authorName: 'Arjun', hostReply: 'Thank you!' });
    expect(JSON.stringify(list.body)).not.toMatch(/Mehta|@example/);

    const search = await get('/chargers/search?lat=18.559&lng=73.7868&radiusKm=5');
    expect(search.body.data[0].rating).toEqual({ average: 5, count: 1 });

    await prisma.review.update({ where: { id: reviewId }, data: { status: 'HIDDEN' } });
    const hidden = (await get(`/chargers/${charger.id}/reviews`)).body.data as ChargerReviewsDto;
    expect(hidden).toEqual({ rating: null, distribution: [0, 0, 0, 0, 0], reviews: [] });
  });

  it('enforces 1–5 stars in the database too', async () => {
    const { charger, driver } = await setup();
    const id = await completedBooking(driver.accessToken, charger);
    await expect(
      prisma.review.create({
        data: { bookingId: id, chargerId: charger.id, authorId: driver.user.id, rating: 6 },
      }),
    ).rejects.toThrow();
  });
});

describe('favourites', () => {
  it('saves, lists without a distance, and removes a charger', async () => {
    const { host, charger, driver } = await setup();
    expect((await get('/favorites')).status).toBe(401);

    expect((await send('put', `/favorites/${charger.id}`, driver.accessToken)).status).toBe(204);
    expect((await send('put', `/favorites/${charger.id}`, driver.accessToken)).status).toBe(204);
    const list = await get('/favorites', driver.accessToken);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ id: charger.id, distanceKm: null, rating: null });
    expect(JSON.stringify(list.body)).not.toContain(charger.privateDetails?.addressLine ?? 'B-204');

    // A hidden charger drops out of the list but stays saved.
    await send('post', `/chargers/${charger.id}/deactivate`, host.accessToken);
    expect((await get('/favorites', driver.accessToken)).body.data).toHaveLength(0);
    expect((await send('put', `/favorites/${charger.id}`, driver.accessToken)).status).toBe(404);

    expect((await send('delete', `/favorites/${charger.id}`, driver.accessToken)).status).toBe(204);
    expect(await prisma.favorite.count()).toBe(0);
  });
});

describe('reports', () => {
  it('files reports about a charger, a booking or a review, for the people involved only', async () => {
    const { host, charger, driver } = await setup();
    const charged = await send('post', '/reports', driver.accessToken, {
      chargerId: charger.id,
      category: 'SAFETY',
      description: 'The socket was very hot to touch.',
    });
    expect(charged.status).toBe(201);
    expect(charged.body.data).toMatchObject({
      status: 'OPEN',
      category: 'SAFETY',
      chargerId: charger.id,
    });

    const id = await completedBooking(driver.accessToken, charger);
    const stranger = await createSignedInUser(app);
    const report = {
      bookingId: id,
      category: 'CHARGER_FAULT',
      description: 'It stopped after ten minutes.',
    };
    expect((await send('post', '/reports', stranger.accessToken, report)).status).toBe(404);
    const byHost = await send('post', '/reports', host.accessToken, report);
    expect(byHost.status).toBe(201);
    expect(byHost.body.data.chargerId).toBe(charger.id);

    expect(
      (
        await send('post', '/reports', driver.accessToken, {
          category: 'SAFETY',
          description: 'No target given',
        })
      ).status,
    ).toBe(400);

    const mine = await get('/reports/me', driver.accessToken);
    expect(mine.body.data).toHaveLength(1);
  });
});
