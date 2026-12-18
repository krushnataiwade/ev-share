import { z } from 'zod';
import { CHARGER_TYPES, CONNECTOR_TYPES, PRICING_MODELS } from '../constants/domain';
import type {
  BookingMode,
  ChargerType,
  ConnectorType,
  PricingModel,
  VerificationStatus,
} from '../constants/domain';

export const MAX_SEARCH_RADIUS_KM = 50;
export const SEARCH_SORTS = ['distance', 'price'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/** Query strings arrive as text; a blank value means "not set", so defaults still apply. */
const blank = (value: unknown) => (value === '' ? undefined : value);
const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess(blank, z.coerce.number().pipe(schema).optional());
const numberWithDefault = (schema: z.ZodNumber, fallback: number) =>
  z.preprocess(blank, z.coerce.number().pipe(schema).default(fallback));
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(blank, z.enum(values).optional());

/**
 * `GET /chargers/search`. Rating, reliability and "free between from and to" filters arrive
 * with reviews (Phase 7), reliability (Phase 8) and bookings (Phase 5).
 */
export const chargerSearchQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radiusKm: numberWithDefault(z.number().positive().max(MAX_SEARCH_RADIUS_KM), 10),
    connector: optionalEnum(CONNECTOR_TYPES),
    chargerType: optionalEnum(CHARGER_TYPES),
    minPowerKw: optionalNumber(z.number().positive().max(1000)),
    pricingModel: optionalEnum(PRICING_MODELS),
    /** Paise per unit of `pricingModel` (hour or kWh); needs `pricingModel`. */
    maxPrice: optionalNumber(z.number().int().min(0)),
    sort: z.preprocess(blank, z.enum(SEARCH_SORTS).default('distance')),
    page: numberWithDefault(z.number().int().min(1).max(1000), 1),
    limit: numberWithDefault(z.number().int().min(1).max(50), 20),
  })
  .refine((query) => query.maxPrice === undefined || query.pricingModel !== undefined, {
    error: 'Choose per hour or per kWh to filter by price',
    path: ['maxPrice'],
  });
export type ChargerSearchQuery = z.output<typeof chargerSearchQuerySchema>;

/** One search result. Location and distance use the approximate point only (ADR-12). */
export interface ChargerSummaryDto {
  id: string;
  title: string;
  locality: string;
  city: string;
  approxLatitude: number;
  approxLongitude: number;
  /** From the searched point to the approximate location, to 0.1 km. */
  distanceKm: number;
  chargerType: ChargerType;
  powerKw: number;
  connectorTypes: ConnectorType[];
  pricingModel: PricingModel;
  priceAmount: number;
  /**
   * What an hour of charging at full charger power costs: the hourly price, or the price per
   * kWh × power. Makes per-hour and per-kWh listings comparable; used for sorting by price.
   */
  estimatedHourlyCostPaise: number;
  bookingMode: BookingMode;
  coverImageUrl: string | null;
  host: { displayName: string; verificationStatus: VerificationStatus };
  verificationStatus: VerificationStatus;
  isDemo: boolean;
}

export const geocodeQuerySchema = z.object({
  q: z
    .string({ error: 'Enter a place to search for' })
    .trim()
    .min(3, 'Enter at least 3 characters')
    .max(120, 'Use at most 120 characters'),
});

export interface GeocodeResult {
  label: string;
  latitude: number;
  longitude: number;
}
