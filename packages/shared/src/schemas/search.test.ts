import { describe, expect, it } from 'vitest';
import { chargerSearchQuerySchema, geocodeQuerySchema } from './search';

describe('chargerSearchQuerySchema', () => {
  it('reads query strings and fills defaults, also for blank values', () => {
    const omitted = chargerSearchQuerySchema.parse({ lat: '18.52', lng: '73.85' });
    const blank = chargerSearchQuerySchema.parse({
      lat: '18.52',
      lng: '73.85',
      radiusKm: '',
      sort: '',
      page: '',
      limit: '',
      connector: '',
      minPowerKw: '',
    });
    const expected = {
      lat: 18.52,
      lng: 73.85,
      radiusKm: 10,
      sort: 'distance',
      preset: 'BALANCED',
      page: 1,
      limit: 20,
    };
    expect(omitted).toEqual(expected);
    expect(blank).toEqual(expected);
  });

  it('parses every filter', () => {
    expect(
      chargerSearchQuerySchema.parse({
        lat: '18.52',
        lng: '73.85',
        radiusKm: '25',
        connector: 'CCS2',
        chargerType: 'DC',
        minPowerKw: '30',
        pricingModel: 'PER_KWH',
        maxPrice: '2000',
        sort: 'price',
        page: '2',
        limit: '10',
      }),
    ).toEqual({
      lat: 18.52,
      lng: 73.85,
      radiusKm: 25,
      connector: 'CCS2',
      chargerType: 'DC',
      minPowerKw: 30,
      pricingModel: 'PER_KWH',
      maxPrice: 2000,
      sort: 'price',
      preset: 'BALANCED',
      page: 2,
      limit: 10,
    });
  });

  it('rejects bad values, a radius over 50 km and a price limit without its unit', () => {
    const paths = (query: Record<string, string>) =>
      chargerSearchQuerySchema
        .safeParse({ lat: '18.52', lng: '73.85', ...query })
        .error?.issues.map((issue) => issue.path.join('.'));
    expect(paths({ lat: 'north' })).toEqual(['lat']);
    expect(paths({ radiusKm: '51' })).toEqual(['radiusKm']);
    expect(paths({ connector: 'USB' })).toEqual(['connector']);
    expect(paths({ sort: 'rating' })).toEqual(['sort']);
    expect(paths({ limit: '500' })).toEqual(['limit']);
    expect(paths({ maxPrice: '2000' })).toEqual(['maxPrice']);
  });
});

describe('geocodeQuerySchema', () => {
  it('trims and needs 3 to 120 characters', () => {
    expect(geocodeQuerySchema.parse({ q: '  Baner, Pune ' })).toEqual({ q: 'Baner, Pune' });
    expect(geocodeQuerySchema.safeParse({ q: ' ab ' }).success).toBe(false);
    expect(geocodeQuerySchema.safeParse({ q: 'x'.repeat(121) }).success).toBe(false);
    expect(geocodeQuerySchema.safeParse({}).success).toBe(false);
  });
});
