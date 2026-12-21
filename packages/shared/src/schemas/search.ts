import { z } from 'zod';
import { CHARGER_TYPES, CONNECTOR_TYPES, PRICING_MODELS } from '../constants/domain';
import { blank, numberWithDefault, optionalEnum, optionalNumber } from './common';
import type {
  BookingMode,
  ChargerType,
  ConnectorType,
  PricingModel,
  VerificationStatus,
} from '../constants/domain';
import {
  type AvailabilityDto,
  MATCH_PRESETS,
  type MatchDto,
  type ReliabilityDto,
} from '../domain/scores';
import type { RatingSummaryDto } from './trust';

export const MAX_SEARCH_RADIUS_KM = 50;
export const SEARCH_SORTS = ['distance', 'price', 'best'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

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
    /** What "best match" favours (§10); used only with sort=best. */
    preset: z.preprocess(blank, z.enum(MATCH_PRESETS).default('BALANCED')),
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
  /** From the searched point to the approximate location, to 0.1 km; null without a point (favourites). */
  distanceKm: number | null;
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
  /** Published reviews; null when there are none. */
  rating: RatingSummaryDto | null;
  /** Rule-based reliability (§11); score is null while the charger is new. */
  reliability: ReliabilityDto;
  /** How sure we can be that the schedule is real (§12). Never "online" or "live". */
  availability: AvailabilityDto;
  /** Only when sorted by best match: the score, its parts and why. */
  match: MatchDto | null;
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
