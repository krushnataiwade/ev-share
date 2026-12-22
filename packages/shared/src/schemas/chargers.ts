import { z } from 'zod';
import {
  AMENITIES,
  type Amenity,
  BOOKING_MODES,
  type BookingMode,
  CHARGER_TYPES,
  type ChargerStatus,
  type ChargerType,
  CONNECTOR_TYPES,
  CONNECTORS,
  type ConnectorType,
  connectorSupports,
  MAX_BOOKING_MINUTES,
  MIN_BOOKING_MINUTES,
  PRICING_MODELS,
  type PricingModel,
  SLOT_MINUTES,
  type VerificationStatus,
  WEEKDAYS,
} from '../constants/domain';
import type { LoadGuard } from '../domain/loadGuard';
import { oneDecimal, optionalText } from './common';

/** Highest price a host can set, in paise (₹1,000 per hour or per kWh). */
export const MAX_PRICE_PAISE = 100_000;
/** AC charging tops out well below this; anything higher is a typo or a DC charger. */
const MAX_AC_POWER_KW = 50;

const isTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

const text = (label: string, min: number, max: number) =>
  z
    .string({ error: `Enter ${label}` })
    .trim()
    .min(min, `Enter ${label} (at least ${min} characters)`)
    .max(max, `Must be at most ${max} characters`);

const bookingMinutes = (label: string) =>
  z
    .number({ error: `Enter the ${label}` })
    .int(`Use whole minutes`)
    .min(MIN_BOOKING_MINUTES, `Must be at least ${MIN_BOOKING_MINUTES} minutes`)
    .max(MAX_BOOKING_MINUTES, `Must be at most ${MAX_BOOKING_MINUTES / 60} hours`)
    .multipleOf(SLOT_MINUTES, `Use steps of ${SLOT_MINUTES} minutes`);

/** Every charger field as the host edits it. Cross-field rules live in {@link chargerRules}. */
const chargerFields = z.object({
  title: text('a title', 5, 80),
  description: text('a description', 20, 2000),
  addressLine: text('the street address', 5, 200),
  locality: text('the locality or area', 2, 100),
  city: text('the city', 2, 100),
  state: text('the state', 2, 100),
  postalCode: z
    .string({ error: 'Enter the PIN code' })
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code'),
  latitude: z
    .number({ error: 'Pick the location on the map' })
    .min(-90, 'Latitude must be between -90 and 90')
    .max(90, 'Latitude must be between -90 and 90'),
  longitude: z
    .number({ error: 'Pick the location on the map' })
    .min(-180, 'Longitude must be between -180 and 180')
    .max(180, 'Longitude must be between -180 and 180'),
  timezone: z.string().refine(isTimeZone, { error: 'Unknown time zone' }).optional(),
  chargerType: z.enum(CHARGER_TYPES, { error: 'Choose AC or DC' }),
  powerKw: oneDecimal('power (kW)', 1, 400),
  connectorTypes: z
    .array(z.enum(CONNECTOR_TYPES), { error: 'Choose at least one connector' })
    .min(1, 'Choose at least one connector')
    .refine((list) => new Set(list).size === list.length, { error: 'Connectors must be unique' }),
  pricingModel: z.enum(PRICING_MODELS, { error: 'Choose per hour or per kWh' }),
  /** Paise per hour or per kWh, depending on `pricingModel`. 0 = free. */
  priceAmount: z
    .number({ error: 'Enter a price' })
    .int('Price must be in whole paise')
    .min(0, 'Price cannot be negative')
    .max(MAX_PRICE_PAISE, 'Price must be at most ₹1,000'),
  bookingMode: z.enum(BOOKING_MODES).optional(),
  minBookingMinutes: bookingMinutes('minimum booking length').optional(),
  maxBookingMinutes: bookingMinutes('maximum booking length').optional(),
  amenities: z
    .array(z.enum(AMENITIES))
    .refine((list) => new Set(list).size === list.length, { error: 'Amenities must be unique' })
    .optional(),
  /** Private: shown only to the host, admins and users with a confirmed booking (ADR-12). */
  accessInstructions: optionalText(1000),
  safetyInstructions: optionalText(1000),
});

type ChargerFieldsOutput = z.output<typeof chargerFields>;

/** Rules that involve more than one field. Also applied to the merged result of an update. */
function chargerRules(data: ChargerFieldsOutput, ctx: z.RefinementCtx) {
  for (const [index, connector] of data.connectorTypes.entries()) {
    if (!connectorSupports(connector, data.chargerType)) {
      ctx.addIssue({
        code: 'custom',
        path: ['connectorTypes', index],
        message: `${CONNECTORS[connector].label} is not offered on ${data.chargerType} chargers`,
      });
    }
  }
  if (data.chargerType === 'AC' && data.powerKw > MAX_AC_POWER_KW) {
    ctx.addIssue({
      code: 'custom',
      path: ['powerKw'],
      message: `AC chargers deliver at most ${MAX_AC_POWER_KW} kW`,
    });
  }
  const min = data.minBookingMinutes ?? MIN_BOOKING_MINUTES;
  const max = data.maxBookingMinutes ?? MAX_BOOKING_MINUTES;
  if (min > max) {
    ctx.addIssue({
      code: 'custom',
      path: ['maxBookingMinutes'],
      message: 'The maximum booking length must not be shorter than the minimum',
    });
  }
}

export const createChargerSchema = chargerFields.superRefine(chargerRules);
export type CreateChargerInput = z.input<typeof createChargerSchema>;

/**
 * Partial update. The service merges it into the stored charger and validates the result
 * with {@link createChargerSchema}, so cross-field rules hold after every edit.
 */
export const updateChargerSchema = chargerFields
  .partial()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateChargerInput = z.input<typeof updateChargerSchema>;

/** One weekly window in the charger's local time, e.g. Mon 18:00–22:00. */
export const availabilityRuleSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startMinute: z
      .number()
      .int()
      .min(0)
      .max(24 * 60 - SLOT_MINUTES)
      .multipleOf(SLOT_MINUTES, `Use steps of ${SLOT_MINUTES} minutes`),
    endMinute: z
      .number()
      .int()
      .min(SLOT_MINUTES)
      .max(24 * 60)
      .multipleOf(SLOT_MINUTES, `Use steps of ${SLOT_MINUTES} minutes`),
  })
  .refine((rule) => rule.startMinute < rule.endMinute, {
    error: 'The window must end after it starts',
    path: ['endMinute'],
  });
export type AvailabilityRule = z.output<typeof availabilityRuleSchema>;

/** The full weekly schedule; it replaces the previous one. Overnight windows are two rules. */
export const availabilityRulesSchema = z
  .object({ rules: z.array(availabilityRuleSchema).max(7 * 6, 'Too many windows') })
  .superRefine(({ rules }, ctx) => {
    const sorted = rules
      .map((rule, index) => ({ ...rule, index }))
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);
    for (let i = 1; i < sorted.length; i++) {
      const previous = sorted[i - 1];
      const current = sorted[i];
      if (previous && current && current.dayOfWeek === previous.dayOfWeek) {
        if (current.startMinute < previous.endMinute) {
          ctx.addIssue({
            code: 'custom',
            path: ['rules', current.index],
            message: `Overlaps another ${WEEKDAYS[current.dayOfWeek]} window`,
          });
        }
      }
    }
  });
export type AvailabilityRulesInput = z.input<typeof availabilityRulesSchema>;

const minuteOfDay = (label: string) =>
  z
    .number({ error: `Choose the ${label}` })
    .int()
    .min(0)
    .max(24 * 60 - SLOT_MINUTES)
    .multipleOf(SLOT_MINUTES, `Use steps of ${SLOT_MINUTES} minutes`);

/** Load Guard settings (see domain/loadGuard.ts). An end before the start runs past midnight. */
export const loadGuardSchema = z
  .object({
    sanctionedLoadKw: oneDecimal('sanctioned load (kW)', 1, 100),
    homePeakKw: oneDecimal('home use in busy hours (kW)', 0, 100),
    busyStartMinute: minuteOfDay('start of the busy hours'),
    busyEndMinute: minuteOfDay('end of the busy hours'),
  })
  .refine((guard) => guard.busyStartMinute !== guard.busyEndMinute, {
    error: 'The busy hours must end at a different time than they start',
    path: ['busyEndMinute'],
  });

/** `null` turns Load Guard off. */
export const setLoadGuardSchema = z.object({ loadGuard: loadGuardSchema.nullable() });
export type SetLoadGuardInput = z.input<typeof setLoadGuardSchema>;

export interface LoadGuardDto extends LoadGuard {
  /** Home + charger pass the sanctioned load, so the busy hours are closed to bookings. */
  closes: boolean;
  /** kW left in the busy hours with the charger on (negative: it would overload). */
  headroomKw: number;
}

/** Fields only the host, admins and (later) users with a confirmed booking may see. */
export interface ChargerPrivateDetails {
  addressLine: string;
  postalCode: string;
  latitude: number;
  longitude: number;
  accessInstructions: string | null;
}

/** A listing photo. The first one is the cover. */
export interface ChargerImageDto {
  id: string;
  /** Absolute (cloud storage) or relative to the API origin (local storage in development). */
  url: string;
}

export interface ChargerDto {
  id: string;
  host: { id: string; displayName: string; verificationStatus: VerificationStatus };
  title: string;
  description: string;
  locality: string;
  city: string;
  state: string;
  /** Public location, 100–300 m from the real spot (ADR-12). */
  approxLatitude: number;
  approxLongitude: number;
  timezone: string;
  chargerType: ChargerType;
  powerKw: number;
  connectorTypes: ConnectorType[];
  pricingModel: PricingModel;
  priceAmount: number;
  currency: 'INR';
  bookingMode: BookingMode;
  minBookingMinutes: number;
  maxBookingMinutes: number;
  amenities: Amenity[];
  safetyInstructions: string | null;
  status: ChargerStatus;
  verificationStatus: VerificationStatus;
  hostConfirmedAvailableAt: string | null;
  isDemo: boolean;
  availabilityRules: AvailabilityRule[];
  images: ChargerImageDto[];
  /** `null` unless the viewer may see the exact location and access details. */
  privateDetails: ChargerPrivateDetails | null;
  /** Load Guard settings, for the host and admins only; `null` when off or not visible. */
  loadGuard: LoadGuardDto | null;
  createdAt: string;
  updatedAt: string;
}
