import type { GeocodeResult } from '@ev-share/shared';
import { z } from 'zod';
import { serviceUnavailable } from '../../lib/errors';

export interface Geocoder {
  /** Places in India matching `query`, best first. */
  search(query: string): Promise<GeocodeResult[]>;
}

export interface NominatimOptions {
  /** Identifies the app to Nominatim, as its usage policy requires. */
  userAgent: string;
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
  /** Nominatim allows at most one request per second from one application. */
  minIntervalMs?: number;
  cacheTtlMs?: number;
  cacheSize?: number;
  timeoutMs?: number;
  now?: () => number;
}

const nominatimResponse = z.array(
  z.object({ display_name: z.string(), lat: z.coerce.number(), lon: z.coerce.number() }),
);

/**
 * "Baner, Pune, Pune City Subdistrict, Pune District, Maharashtra, 411069, India" becomes
 * "Baner, Pune, Maharashtra": administrative units, PIN codes, repeats and the country go.
 */
export function tidyLabel(displayName: string): string {
  const parts: string[] = [];
  for (const part of displayName.split(',').map((p) => p.trim())) {
    if (!part || part === 'India' || /^\d{6}$/.test(part)) continue;
    // Never the first part: that is the place itself (e.g. "Magarpatta City").
    const adminUnit = /\b(Subdistrict|District|Taluka|Tehsil|Tahsil|Division|City)$/.test(part);
    if (adminUnit && parts.length > 0) continue;
    if (!parts.includes(part)) parts.push(part);
  }
  return parts.join(', ');
}

const unavailable = () =>
  serviceUnavailable('Address search is unavailable right now. Please try again in a moment.');

/** "  Baner ,  PUNE " and "baner, pune" are the same lookup. */
const cacheKey = (query: string) =>
  query.toLowerCase().replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();

/**
 * Server-side proxy to Nominatim (ADR-13): results are cached, identical concurrent lookups
 * share one request, and upstream calls are spaced at least `minIntervalMs` apart.
 */
export function createNominatimGeocoder({
  userAgent,
  baseUrl,
  fetch = globalThis.fetch,
  minIntervalMs = 1100,
  cacheTtlMs = 24 * 60 * 60 * 1000,
  cacheSize = 500,
  timeoutMs = 5000,
  now = Date.now,
}: NominatimOptions): Geocoder {
  const cache = new Map<string, { results: GeocodeResult[]; expires: number }>();
  const inFlight = new Map<string, Promise<GeocodeResult[]>>();
  let queue: Promise<unknown> = Promise.resolve();
  let lastCall = Number.NEGATIVE_INFINITY;

  /** Runs `task` after the previous upstream call, no sooner than `minIntervalMs` after it. */
  const throttled = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(async () => {
      const wait = lastCall + minIntervalMs - now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastCall = now();
      return task();
    });
    queue = run.catch(() => undefined);
    return run;
  };

  async function lookup(query: string): Promise<GeocodeResult[]> {
    const url = new URL('/search', baseUrl);
    url.search = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      countrycodes: 'in',
      limit: '5',
      'accept-language': 'en',
    }).toString();

    let response: Response;
    try {
      response = await throttled(() =>
        fetch(url, {
          headers: { 'User-Agent': userAgent, Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        }),
      );
    } catch {
      throw unavailable();
    }
    if (!response.ok) throw unavailable();
    const parsed = nominatimResponse.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw unavailable();
    return (
      parsed.data
        .filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lon))
        .map((place) => ({
          label: tidyLabel(place.display_name),
          latitude: place.lat,
          longitude: place.lon,
        }))
        // Neighbouring map features often share a label; one entry per label is enough.
        .filter((place, index, all) => all.findIndex((p) => p.label === place.label) === index)
    );
  }

  return {
    async search(query) {
      const key = cacheKey(query);
      const hit = cache.get(key);
      if (hit && hit.expires > now()) {
        cache.delete(key); // re-insert: Map order doubles as least-recently-used order
        cache.set(key, hit);
        return hit.results;
      }
      const pending = inFlight.get(key);
      if (pending) return pending;

      const request = lookup(query)
        .then((results) => {
          cache.set(key, { results, expires: now() + cacheTtlMs });
          while (cache.size > cacheSize) cache.delete(cache.keys().next().value as string);
          return results;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, request);
      return request;
    },
  };
}
