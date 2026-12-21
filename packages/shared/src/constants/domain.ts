/** Enum values shared by the API (Prisma enums) and the web app. Keep in sync with schema.prisma. */

export const ROLES = ['USER', 'HOST', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const CONNECTOR_TYPES = [
  'TYPE_2',
  'CCS2',
  'CHADEMO',
  'GB_T',
  'BHARAT_AC001',
  'BHARAT_DC001',
  'IEC_60309',
  'DOMESTIC_15A_SOCKET',
] as const;
export type ConnectorType = (typeof CONNECTOR_TYPES)[number];

export interface ConnectorInfo {
  label: string;
  current: 'AC' | 'DC' | 'AC/DC';
  /** Short, factual description shown in pickers and listings. */
  description: string;
}

/** Display metadata for connectors used in India (PROJECT_CONTEXT §6.1). */
export const CONNECTORS: Record<ConnectorType, ConnectorInfo> = {
  TYPE_2: { label: 'Type 2', current: 'AC', description: 'Most AC home and public chargers' },
  CCS2: { label: 'CCS2', current: 'DC', description: 'DC fast charging for most new cars' },
  CHADEMO: { label: 'CHAdeMO', current: 'DC', description: 'Older Japanese DC fast charging' },
  GB_T: {
    label: 'GB/T',
    current: 'AC/DC',
    description: 'Chinese standard (AC and DC variants), some imported vehicles',
  },
  BHARAT_AC001: {
    label: 'Bharat AC-001',
    current: 'AC',
    description: 'Indian low-power AC standard',
  },
  BHARAT_DC001: {
    label: 'Bharat DC-001',
    current: 'DC',
    description: 'Indian low-power DC standard',
  },
  IEC_60309: { label: 'IEC 60309', current: 'AC', description: 'Industrial socket (blue/red)' },
  DOMESTIC_15A_SOCKET: {
    label: '15 A 3-pin socket',
    current: 'AC',
    description: 'Household socket for portable 2W/3W/car chargers',
  },
};

export const CHARGER_TYPES = ['AC', 'DC'] as const;
export type ChargerType = (typeof CHARGER_TYPES)[number];

export const PRICING_MODELS = ['PER_HOUR', 'PER_KWH'] as const;
export type PricingModel = (typeof PRICING_MODELS)[number];

/** INSTANT confirms a booking at once; REQUEST waits for the host to approve. */
export const BOOKING_MODES = ['INSTANT', 'REQUEST'] as const;
export type BookingMode = (typeof BOOKING_MODES)[number];

export const CHARGER_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE', 'SUSPENDED'] as const;
export type ChargerStatus = (typeof CHARGER_STATUSES)[number];

export const VERIFICATION_STATUSES = ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** Whether a connector can be offered on an AC or a DC charger. */
export function connectorSupports(connector: ConnectorType, chargerType: ChargerType): boolean {
  const current = CONNECTORS[connector].current;
  return current === 'AC/DC' || current === chargerType;
}

export const AMENITIES = [
  'COVERED_PARKING',
  'OPEN_PARKING',
  'RESTROOM',
  'DRINKING_WATER',
  'SEATING',
  'WIFI',
  'FOOD_NEARBY',
  'CCTV',
  'SECURITY_GUARD',
  'WHEELCHAIR_ACCESSIBLE',
] as const;
export type Amenity = (typeof AMENITIES)[number];

export const AMENITY_LABELS: Record<Amenity, string> = {
  COVERED_PARKING: 'Covered parking',
  OPEN_PARKING: 'Open parking',
  RESTROOM: 'Restroom',
  DRINKING_WATER: 'Drinking water',
  SEATING: 'Seating',
  WIFI: 'Wi-Fi',
  FOOD_NEARBY: 'Food nearby',
  CCTV: 'CCTV',
  SECURITY_GUARD: 'Security guard',
  WHEELCHAIR_ACCESSIBLE: 'Wheelchair accessible',
};

/** Day 0 is Sunday, matching JavaScript's `Date#getDay()`. */
export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Booking and availability times snap to this grid (PROJECT_CONTEXT §8.2). */
export const SLOT_MINUTES = 30;
/** Platform limits on one booking; a charger may only tighten them. */
export const MIN_BOOKING_MINUTES = 30;
export const MAX_BOOKING_MINUTES = 480;

/** Booking lifecycle (PROJECT_CONTEXT §8.1). */
export const BOOKING_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'CHECKED_IN',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
  'EXPIRED',
  'NO_SHOW',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Who caused a change: attribution feeds reliability (Phase 8). */
export const ACTOR_TYPES = ['USER', 'HOST', 'ADMIN', 'SYSTEM'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const CANCELLATION_REASONS = [
  'USER_CANCELLED',
  'HOST_CANCELLED',
  'ACCESS_FAILURE',
  'ADMIN_ACTION',
  'CHARGER_SUSPENDED',
] as const;
export type CancellationReason = (typeof CANCELLATION_REASONS)[number];

export const NOTIFICATION_TYPES = [
  'BOOKING_REQUESTED',
  'BOOKING_CONFIRMED',
  'BOOKING_REJECTED',
  'BOOKING_CANCELLED',
  'BOOKING_EXPIRED',
  'BOOKING_REMINDER',
  'NO_SHOW',
  'BOOKING_CHECKED_IN',
  'BOOKING_COMPLETED',
  'REVIEW_REMINDER',
  'REVIEW_RECEIVED',
  'REPORT_UPDATE',
  'LISTING_STATUS',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Charging sessions (PROJECT_CONTEXT §13). Only simulated sessions exist (ADR-11). */
export const CHARGING_MODES = ['SIMULATED', 'HARDWARE'] as const;
export type ChargingMode = (typeof CHARGING_MODES)[number];

export const SESSION_STATUSES = ['ACTIVE', 'ENDED'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const SESSION_END_REASONS = [
  'USER_STOPPED',
  'TARGET_REACHED',
  'BOOKING_ENDED',
  'CHECKED_OUT',
] as const;
export type SessionEndReason = (typeof SESSION_END_REASONS)[number];

/** Demo speeds for the simulation; the chosen speed is always shown on screen. */
export const SIMULATION_SPEEDS = [1, 10, 60] as const;
export type SimulationSpeed = (typeof SIMULATION_SPEEDS)[number];

/** Where a number comes from (ADR-14); nothing in EV Share is measured. */
export const DATA_SOURCES = ['SIMULATED', 'ESTIMATED', 'HOST_REPORTED', 'DEMO'] as const;
export type DataSource = (typeof DATA_SOURCES)[number];

/** Charger photos: per-charger count, per-file size, and the accepted upload formats. */
export const MAX_CHARGER_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];
