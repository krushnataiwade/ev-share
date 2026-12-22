import {
  AMENITIES,
  type Amenity,
  type ChargerDto,
  type CreateChargerInput,
} from '@ev-share/shared';
import type { Prisma } from '../../generated/prisma/client';
import { loadGuardOf, toLoadGuardDto } from './loadGuard';

/** Everything a charger response needs, loaded in one query. */
export const CHARGER_INCLUDE = {
  host: {
    select: {
      id: true,
      hostProfile: { select: { displayName: true, verificationStatus: true } },
    },
  },
  availabilityRules: {
    select: { dayOfWeek: true, startMinute: true, endMinute: true },
    orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
  },
  images: {
    select: { id: true, url: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.ChargerInclude;

export type ChargerRow = Prisma.ChargerGetPayload<{ include: typeof CHARGER_INCLUDE }>;

const isAmenity = (value: string): value is Amenity =>
  (AMENITIES as readonly string[]).includes(value);

/**
 * Builds the response. Exact coordinates, street address, PIN code and access instructions
 * are included only when `includePrivate` is set (owner or admin; confirmed bookings later).
 */
export function toChargerDto(
  row: ChargerRow,
  { includePrivate }: { includePrivate: boolean },
): ChargerDto {
  return {
    id: row.id,
    host: {
      id: row.host.id,
      displayName: row.host.hostProfile?.displayName ?? 'Host',
      verificationStatus: row.host.hostProfile?.verificationStatus ?? 'UNVERIFIED',
    },
    title: row.title,
    description: row.description,
    locality: row.locality,
    city: row.city,
    state: row.state,
    approxLatitude: row.approxLatitude.toNumber(),
    approxLongitude: row.approxLongitude.toNumber(),
    timezone: row.timezone,
    chargerType: row.chargerType,
    powerKw: row.powerKw.toNumber(),
    connectorTypes: row.connectorTypes,
    pricingModel: row.pricingModel,
    priceAmount: row.priceAmount,
    currency: 'INR',
    bookingMode: row.bookingMode,
    minBookingMinutes: row.minBookingMinutes,
    maxBookingMinutes: row.maxBookingMinutes,
    amenities: row.amenities.filter(isAmenity),
    safetyInstructions: row.safetyInstructions,
    status: row.status,
    verificationStatus: row.verificationStatus,
    hostConfirmedAvailableAt: row.hostConfirmedAvailableAt?.toISOString() ?? null,
    isDemo: row.isDemo,
    availabilityRules: row.availabilityRules,
    images: row.images,
    // The host's home load is private: only the owner (and admins) see it.
    loadGuard: includePrivate ? toLoadGuardDto(loadGuardOf(row), row.powerKw.toNumber()) : null,
    privateDetails: includePrivate
      ? {
          addressLine: row.addressLine,
          postalCode: row.postalCode,
          latitude: row.latitude.toNumber(),
          longitude: row.longitude.toNumber(),
          accessInstructions: row.accessInstructions,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The stored charger in the shape of a create request, so updates can be merged and re-validated. */
export function toChargerInput(row: ChargerRow): CreateChargerInput {
  return {
    title: row.title,
    description: row.description,
    addressLine: row.addressLine,
    locality: row.locality,
    city: row.city,
    state: row.state,
    postalCode: row.postalCode,
    latitude: row.latitude.toNumber(),
    longitude: row.longitude.toNumber(),
    timezone: row.timezone,
    chargerType: row.chargerType,
    powerKw: row.powerKw.toNumber(),
    connectorTypes: row.connectorTypes,
    pricingModel: row.pricingModel,
    priceAmount: row.priceAmount,
    bookingMode: row.bookingMode,
    minBookingMinutes: row.minBookingMinutes,
    maxBookingMinutes: row.maxBookingMinutes,
    amenities: row.amenities.filter(isAmenity),
    accessInstructions: row.accessInstructions,
    safetyInstructions: row.safetyInstructions,
  };
}
