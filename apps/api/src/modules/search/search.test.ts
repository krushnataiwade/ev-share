import { type ChargerSummaryDto, haversineMeters } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { createCharger, createHost, homeCharger } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

const app = createApp();
const baner = { lat: 18.559, lng: 73.7868 };

/** Chargers around Baner, Pune. Names are the titles. */
const ids: Record<string, string> = {};

beforeAll(async () => {
  await resetDatabase();
  const host = await createHost(app, 'Meera Host');
  const add = async (key: string, overrides: object, publish = true) => {
    const charger = await createCharger(app, host.accessToken, {
      publish,
      overrides: { title: `${key} charger listing`, ...overrides },
    });
    ids[key] = charger.id;
  };
  // At the search point: AC 7.4 kW, ₹90/hour.
  await add('Baner', {});
  // ~2.1 km east: AC 11 kW, ₹60/hour.
  await add('Aundh', { latitude: 18.559, longitude: 73.807, powerKw: 11, priceAmount: 6000 });
  // ~7 km south-east: DC 30 kW CCS2, ₹18/kWh (≈ ₹540 per hour at full power).
  await add('Kothrud', {
    latitude: 18.5074,
    longitude: 73.8077,
    chargerType: 'DC',
    powerKw: 30,
    connectorTypes: ['CCS2'],
    pricingModel: 'PER_KWH',
    priceAmount: 1800,
  });
  // ~120 km away.
  await add('Mumbai', { latitude: 19.076, longitude: 72.8777, city: 'Mumbai' });
  // Not published.
  await add('Draft', { latitude: 18.5591, longitude: 73.7869 }, false);
  // Published, but its host is suspended.
  const suspended = await createHost(app, 'Suspended Host');
  const hidden = await createCharger(app, suspended.accessToken, { publish: true });
  ids.Suspended = hidden.id;
  await prisma.user.update({ where: { id: suspended.user.id }, data: { status: 'SUSPENDED' } });
});
afterAll(() => prisma.$disconnect());

async function search(query: Record<string, string | number>) {
  const res = await request(app)
    .get('/api/v1/chargers/search')
    .query({ ...baner, ...query });
  return res;
}
const titles = (items: ChargerSummaryDto[]) => items.map((item) => item.title.split(' ')[0]);

describe('GET /chargers/search', () => {
  it('finds published chargers within the radius, nearest first, without signing in', async () => {
    const res = await search({ radiusKm: 25 });
    expect(res.status).toBe(200);
    expect(titles(res.body.data)).toEqual(['Baner', 'Aundh', 'Kothrud']);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });

    const near = await search({ radiusKm: 4 });
    expect(titles(near.body.data)).toEqual(['Baner', 'Aundh']);
  });

  it('measures distance to the approximate point and returns no private detail', async () => {
    const res = await search({ radiusKm: 25 });
    for (const item of res.body.data as ChargerSummaryDto[]) {
      const toApprox = haversineMeters(
        { latitude: baner.lat, longitude: baner.lng },
        { latitude: item.approxLatitude, longitude: item.approxLongitude },
      );
      expect(item.distanceKm).toBe(Math.round(toApprox / 100) / 10);
      expect(item).not.toHaveProperty('privateDetails');
      expect(item).not.toHaveProperty('latitude');
    }
    // The charger at the search point is at least 100 m away: its exact spot is never used.
    expect(res.body.data[0].distanceKm).toBeGreaterThanOrEqual(0.1);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain(homeCharger.addressLine);
    expect(body).not.toContain(homeCharger.accessInstructions);
  });

  it('filters by connector, charger type, power and price', async () => {
    expect(titles((await search({ radiusKm: 25, connector: 'CCS2' })).body.data)).toEqual([
      'Kothrud',
    ]);
    expect(titles((await search({ radiusKm: 25, chargerType: 'AC' })).body.data)).toEqual([
      'Baner',
      'Aundh',
    ]);
    expect(titles((await search({ radiusKm: 25, minPowerKw: 10 })).body.data)).toEqual([
      'Aundh',
      'Kothrud',
    ]);
    expect(
      titles((await search({ radiusKm: 25, pricingModel: 'PER_HOUR', maxPrice: 7000 })).body.data),
    ).toEqual(['Aundh']);
  });

  it('sorts by the estimated cost of an hour of charging, so per-kWh and per-hour compare', async () => {
    const res = await search({ radiusKm: 25, sort: 'price' });
    expect(titles(res.body.data)).toEqual(['Aundh', 'Baner', 'Kothrud']);
    expect(
      (res.body.data as ChargerSummaryDto[]).map((item) => item.estimatedHourlyCostPaise),
    ).toEqual([6000, 9000, 54_000]);
  });

  it('pages through results', async () => {
    const second = await search({ radiusKm: 25, limit: 2, page: 2 });
    expect(titles(second.body.data)).toEqual(['Kothrud']);
    expect(second.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
  });

  it('never returns drafts or chargers of suspended hosts', async () => {
    const res = await search({ radiusKm: 50 });
    const found = (res.body.data as ChargerSummaryDto[]).map((item) => item.id);
    expect(found).not.toContain(ids.Draft);
    expect(found).not.toContain(ids.Suspended);
  });

  it('answers 400 with field paths for a bad query', async () => {
    const res = await request(app)
      .get('/api/v1/chargers/search')
      .query({ lat: 'here', lng: 73.8, radiusKm: 80 });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'lat',
      'radiusKm',
    ]);
  });
});
