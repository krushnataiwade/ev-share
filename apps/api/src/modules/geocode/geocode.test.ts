import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { AppError } from '../../lib/errors';
import { createNominatimGeocoder, type Geocoder, tidyLabel } from './geocoder';

const baner = [
  {
    display_name: 'Baner, Pune City, Pune, Maharashtra, 411045, India',
    lat: '18.5642',
    lon: '73.7769',
  },
];

function fakeNominatim(body: unknown = baner, status = 200) {
  return vi.fn<typeof fetch>().mockImplementation(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
}

const geocoder = (
  fetchMock: typeof fetch,
  options: { minIntervalMs?: number; now?: () => number } = {},
) =>
  createNominatimGeocoder({
    userAgent: 'EVShare-test/1.0',
    baseUrl: 'https://nominatim.example',
    fetch: fetchMock,
    minIntervalMs: 0,
    ...options,
  });

describe('Nominatim geocoder', () => {
  it('asks for places in India with an identifying User-Agent and returns tidy results', async () => {
    const fetchMock = fakeNominatim();
    const results = await geocoder(fetchMock).search('Baner, Pune');

    expect(results).toEqual([
      {
        label: 'Baner, Pune, Maharashtra',
        latitude: 18.5642,
        longitude: 73.7769,
      },
    ]);
    const [url, init] = fetchMock.mock.calls[0]!;
    const sent = new URL(String(url));
    expect(sent.origin + sent.pathname).toBe('https://nominatim.example/search');
    expect(Object.fromEntries(sent.searchParams)).toMatchObject({
      q: 'Baner, Pune',
      format: 'jsonv2',
      countrycodes: 'in',
      limit: '5',
    });
    expect(new Headers(init?.headers).get('User-Agent')).toBe('EVShare-test/1.0');
  });

  it('lists each label once', async () => {
    const twice = [
      ...baner,
      { display_name: 'Baner, Pune, Maharashtra, India', lat: '18.5601', lon: '73.7801' },
    ];
    expect(await geocoder(fakeNominatim(twice)).search('Baner')).toHaveLength(1);
  });

  it('answers repeated and concurrent lookups of the same place with one upstream call', async () => {
    const fetchMock = fakeNominatim();
    const service = geocoder(fetchMock);
    await Promise.all([service.search('Baner, Pune'), service.search('  baner ,  PUNE ')]);
    await service.search('BANER, PUNE');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('looks a place up again once the cached answer expires', async () => {
    let clock = 0;
    const fetchMock = fakeNominatim();
    const service = createNominatimGeocoder({
      userAgent: 'EVShare-test/1.0',
      baseUrl: 'https://nominatim.example',
      fetch: fetchMock,
      minIntervalMs: 0,
      cacheTtlMs: 1000,
      now: () => clock,
    });
    await service.search('Baner');
    clock = 999;
    await service.search('Baner');
    clock = 1001;
    await service.search('Baner');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps upstream calls at least the minimum interval apart', async () => {
    const calls: number[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      calls.push(performance.now());
      return new Response(JSON.stringify(baner), { status: 200 });
    });
    const service = geocoder(fetchMock, { minIntervalMs: 60, now: () => performance.now() });
    await Promise.all([service.search('Aundh'), service.search('Baner'), service.search('Wakad')]);
    expect(calls).toHaveLength(3);
    expect(calls[1]! - calls[0]!).toBeGreaterThanOrEqual(55);
    expect(calls[2]! - calls[1]!).toBeGreaterThanOrEqual(55);
  });

  it('reports an outage, an error status or a strange reply as 503, and does not cache it', async () => {
    const failures = [
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')),
      fakeNominatim({ error: 'busy' }, 503),
      fakeNominatim({ unexpected: true }),
    ];
    for (const fetchMock of failures) {
      const service = geocoder(fetchMock);
      const error = await service.search('Baner').catch((err: unknown) => err);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).status).toBe(503);
      await service.search('Baner').catch(() => undefined);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }
  });
});

describe('tidyLabel', () => {
  it('keeps the place, city and state', () => {
    expect(
      tidyLabel('Baner, Pune, Pune City Subdistrict, Pune District, Maharashtra, 411069, India'),
    ).toBe('Baner, Pune, Maharashtra');
    expect(tidyLabel('Koregaon Park, Pune, Maharashtra, India')).toBe(
      'Koregaon Park, Pune, Maharashtra',
    );
    expect(tidyLabel('Mumbai, Maharashtra, India')).toBe('Mumbai, Maharashtra');
    expect(
      tidyLabel('Magarpatta City, Hadapsar, Pune City, Pune, Maharashtra, 411028, India'),
    ).toBe('Magarpatta City, Hadapsar, Pune, Maharashtra');
  });
});

describe('GET /geocode', () => {
  const fake: Geocoder = {
    search: vi.fn(async () => [{ label: 'Baner, Pune', latitude: 18.56, longitude: 73.78 }]),
  };

  it('returns places for a query of 3 or more characters, without signing in', async () => {
    const app = createApp({ geocoder: fake });
    const res = await request(app).get('/api/v1/geocode').query({ q: ' Baner ' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{ label: 'Baner, Pune', latitude: 18.56, longitude: 73.78 }]);
    expect(fake.search).toHaveBeenCalledWith('Baner');

    const short = await request(app).get('/api/v1/geocode').query({ q: 'ab' });
    expect(short.status).toBe(400);
  });

  it('allows 30 address searches per minute per IP', async () => {
    const app = createApp({ geocoder: fake, rateLimitEnabled: true });
    for (let i = 0; i < 30; i++) {
      expect((await request(app).get('/api/v1/geocode').query({ q: 'Baner' })).status).toBe(200);
    }
    const limited = await request(app).get('/api/v1/geocode').query({ q: 'Baner' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
