import { z } from 'zod';
import type {
  ActorType,
  BookingMode,
  BookingStatus,
  CancellationReason,
  ChargerType,
  NotificationType,
  PricingModel,
} from '../constants/domain';
import type { ChargerPrivateDetails } from './chargers';
import type { SessionDto } from './sessions';
import type { ReviewDto } from './trust';
import { blank, decimalNumber, numberWithDefault, optionalText, uuidSchema } from './common';

/** Free slots are served for at most this many days per request. */
export const MAX_AVAILABILITY_DAYS = 14;

/** An instant with an explicit offset, e.g. `2026-12-21T18:00:00+05:30`. */
const instant = (label: string) =>
  z.iso
    .datetime({ offset: true, error: `Enter the ${label} as a date and time` })
    .transform((value) => new Date(value));

/** Only compares two valid instants, so a bad start does not also report the end. */
const endsAfterStart = (value: { startAt: unknown; endAt: unknown }) =>
  !(value.startAt instanceof Date && value.endAt instanceof Date) || value.endAt > value.startAt;
const endAfterStartError = { error: 'The end must be after the start', path: ['endAt'] };

export const createBookingSchema = z
  .object({
    chargerId: uuidSchema,
    startAt: instant('start'),
    endAt: instant('end'),
    vehicleId: uuidSchema.nullish(),
  })
  .refine(endsAfterStart, endAfterStartError);
export type CreateBookingInput = z.input<typeof createBookingSchema>;

/** `Idempotency-Key` header: a retry with the same key returns the first booking. */
export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency-Key must have 8 to 100 characters')
  .max(100, 'Idempotency-Key must have 8 to 100 characters')
  .regex(/^[\w-]+$/, 'Idempotency-Key may use letters, digits, - and _')
  .optional();

/** Optional message with a rejection or cancellation, shown to the other side. */
export const bookingNoteSchema = z.object({ note: optionalText(500) });
export type BookingNoteInput = z.input<typeof bookingNoteSchema>;

export const availabilityQuerySchema = z
  .object({
    from: z.preprocess(blank, instant('start').optional()),
    to: z.preprocess(blank, instant('end').optional()),
  })
  .refine((value) => !value.from || !value.to || value.to > value.from, {
    error: 'The end must be after the start',
    path: ['to'],
  });

export const availabilityBlockSchema = z
  .object({
    startAt: instant('start'),
    endAt: instant('end'),
    reason: optionalText(200),
  })
  .refine(endsAfterStart, endAfterStartError);
export type AvailabilityBlockInput = z.input<typeof availabilityBlockSchema>;

export const BOOKING_SCOPES = ['upcoming', 'past'] as const;
export const HOST_BOOKING_SCOPES = ['requests', 'upcoming', 'past'] as const;
export type BookingScope = (typeof BOOKING_SCOPES)[number];
export type HostBookingScope = (typeof HOST_BOOKING_SCOPES)[number];

const page = numberWithDefault(z.number().int().min(1).max(1000), 1);
const limit = numberWithDefault(z.number().int().min(1).max(50), 20);

export const bookingListQuerySchema = z.object({
  scope: z.preprocess(blank, z.enum(BOOKING_SCOPES).default('upcoming')),
  page,
  limit,
});

export const hostBookingListQuerySchema = z.object({
  scope: z.preprocess(blank, z.enum(HOST_BOOKING_SCOPES).default('requests')),
  page,
  limit,
});

export const notificationListQuerySchema = z.object({
  unread: z.preprocess(blank, z.enum(['true', 'false']).default('false')),
  page,
  limit,
});

/** A free stretch of time; any slot on the 30-minute grid inside it can be booked. */
export interface TimeRangeDto {
  startAt: string;
  endAt: string;
}

/** `GET /chargers/:id/availability`: when the charger can be booked. Says nothing about who booked. */
export interface FreeSlotsDto {
  chargerId: string;
  timezone: string;
  bookingMode: BookingMode;
  slotMinutes: number;
  minBookingMinutes: number;
  maxBookingMinutes: number;
  /** The range looked at, after the minimum lead time and maximum advance are applied. */
  from: string;
  to: string;
  windows: TimeRangeDto[];
}

export interface AvailabilityBlockDto {
  id: string;
  startAt: string;
  endAt: string;
  reason: string | null;
  createdAt: string;
}

export interface BookingEventDto {
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  actorType: ActorType;
  note: string | null;
  createdAt: string;
}

export interface BookingDto {
  id: string;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  charger: {
    id: string;
    title: string;
    locality: string;
    city: string;
    timezone: string;
    chargerType: ChargerType;
    powerKw: number;
    coverImageUrl: string | null;
    host: { id: string; displayName: string };
  };
  /** The person who booked. Hosts see the name only; phone numbers are never shared. */
  driver: { id: string; name: string };
  vehicle: { id: string; nickname: string; make: string | null; model: string | null } | null;
  pricingModel: PricingModel;
  /** Paise per hour or per kWh at the time of booking. */
  unitPrice: number;
  /** Paise. Per hour: the booked time. Per kWh: the most it could cost at full power. */
  estimatedAmount: number;
  currency: 'INR';
  hostRespondBy: string | null;
  respondedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: ActorType | null;
  cancellationReason: CancellationReason | null;
  cancellationNote: string | null;
  isLateCancellation: boolean;
  checkedInAt: string | null;
  completedAt: string | null;
  /** Check-in is possible from `checkInOpensAt` until `checkInClosesAt` (then: no-show). */
  checkInOpensAt: string;
  checkInClosesAt: string;
  /** The simulated charging session, once started. */
  session: SessionDto | null;
  /** The driver's review of a completed booking, with the host's reply. */
  review: ReviewDto | null;
  /** The driver may still review it (completed, within 14 days, not yet reviewed). */
  canReview: boolean;
  /** How the viewer relates to this booking. */
  viewerRole: 'DRIVER' | 'HOST' | 'ADMIN';
  /**
   * Exact address and access notes (ADR-12): for the host and admins, and for the driver
   * while the booking is confirmed or checked in.
   */
  location: ChargerPrivateDetails | null;
  /**
   * Path of the society gate pass page (`/gate/<id>/<signature>`) for the driver and host
   * while the booking is confirmed or checked in; `null` otherwise.
   */
  gatePassPath: string | null;
  /** Energy meter photos read by AI and checked by a person, and what they add up to. */
  meter: MeterSummaryDto;
  events: BookingEventDto[];
  isDemo: boolean;
  createdAt: string;
}

export const METER_KINDS = ['START', 'END'] as const;
export type MeterKind = (typeof METER_KINDS)[number];

/** Multipart field next to the `photo` file. */
export const meterUploadSchema = z.object({
  kind: z.enum(METER_KINDS, { error: 'Say whether this is the start or the end reading' }),
});
export const meterParamsSchema = z.object({ id: uuidSchema, kind: z.enum(METER_KINDS) });
/** A person's check of the number the AI read (or typed in when it could not read it). */
export const meterCorrectionSchema = z.object({
  valueKwh: decimalNumber('meter reading (kWh)', 0, 9_999_999.99, 2),
});
export type MeterCorrectionInput = z.input<typeof meterCorrectionSchema>;

export interface MeterReadingDto {
  /** The reading in use: the AI's, or the one a person entered. `null` until known. */
  valueKwh: number | null;
  /** What the AI read from the photo (`null`: it could not read it). */
  aiValueKwh: number | null;
  aiNote: string | null;
  readBy: 'AI' | 'PERSON';
  photoUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeterSummaryDto {
  start: MeterReadingDto | null;
  end: MeterReadingDto | null;
  /** End minus start, once both are known. */
  energyKwh: number | null;
  /** Paise for per-kWh pricing (energy × price); `null` for per-hour pricing. */
  amount: number | null;
  /** A plain warning when the readings look wrong. */
  warning: string | null;
}

export const gatePassParamsSchema = z.object({
  id: uuidSchema,
  signature: z.string().regex(/^[A-Za-z0-9_-]{22}$/, 'Invalid pass'),
});

export const GATE_PASS_STATUSES = ['VALID_NOW', 'UPCOMING', 'EXPIRED', 'NOT_VALID'] as const;
export type GatePassStatus = (typeof GATE_PASS_STATUSES)[number];

/** What a society guard sees: no address, no phone, the driver's first name only. */
export interface GatePassDto {
  status: GatePassStatus;
  chargerTitle: string;
  locality: string;
  city: string;
  hostName: string;
  driverFirstName: string;
  /** Make and model or nickname of the booked vehicle. */
  vehicle: string | null;
  registrationNumber: string | null;
  startAt: string;
  endAt: string;
  /** The pass works from 15 minutes before the start until the end. */
  validFrom: string;
  validUntil: string;
  timezone: string;
}

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  bookingId: string | null;
  readAt: string | null;
  createdAt: string;
}
