import { type BookingDto, checkInWindow } from '@ev-share/shared';
import type { Prisma } from '../../generated/prisma/client';
import { METER_SELECT, toMeterSummary } from '../meter/meter.mapper';
import { toSessionDto } from '../sessions/session.mapper';
import { reviewDeadline, toReviewDto } from '../trust/review.mapper';
import type { NoticeContext } from './notices';
import { gatePassPath } from './gatePass';
import { policyOf } from './policy';

/** Everything a booking response needs, loaded in one query. */
export const BOOKING_INCLUDE = {
  charger: {
    select: {
      id: true,
      hostId: true,
      title: true,
      locality: true,
      city: true,
      timezone: true,
      chargerType: true,
      powerKw: true,
      addressLine: true,
      postalCode: true,
      latitude: true,
      longitude: true,
      accessInstructions: true,
      host: { select: { name: true, hostProfile: { select: { displayName: true } } } },
      images: {
        select: { url: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        take: 1,
      },
    },
  },
  user: { select: { id: true, name: true } },
  vehicle: {
    select: {
      id: true,
      nickname: true,
      make: true,
      model: true,
      batteryCapacityKwh: true,
      maxAcKw: true,
      maxDcKw: true,
    },
  },
  meterReadings: { select: METER_SELECT },
  session: true,
  review: {
    select: {
      id: true,
      rating: true,
      comment: true,
      createdAt: true,
      hostReply: true,
      hostRepliedAt: true,
      status: true,
    },
  },
  events: {
    select: { fromStatus: true, toStatus: true, actorType: true, note: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.BookingInclude;

export type BookingRow = Prisma.BookingGetPayload<{ include: typeof BOOKING_INCLUDE }>;

export type ViewerRole = BookingDto['viewerRole'];

/** Statuses in which the driver may see the exact address and access notes (ADR-12). */
const DRIVER_SEES_LOCATION = new Set(['CONFIRMED', 'CHECKED_IN']);

export function toBookingDto(row: BookingRow, viewerRole: ViewerRole, now: Date): BookingDto {
  const { charger, vehicle } = row;
  const checkIn = checkInWindow(row.startAt, policyOf(row.policySnapshot));
  const showLocation = viewerRole !== 'DRIVER' || DRIVER_SEES_LOCATION.has(row.status);
  return {
    id: row.id,
    status: row.status,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    charger: {
      id: charger.id,
      title: charger.title,
      locality: charger.locality,
      city: charger.city,
      timezone: charger.timezone,
      chargerType: charger.chargerType,
      powerKw: charger.powerKw.toNumber(),
      coverImageUrl: charger.images[0]?.url ?? null,
      host: {
        id: charger.hostId,
        displayName: charger.host.hostProfile?.displayName ?? charger.host.name,
      },
    },
    driver: { id: row.user.id, name: row.user.name },
    vehicle: vehicle
      ? { id: vehicle.id, nickname: vehicle.nickname, make: vehicle.make, model: vehicle.model }
      : null,
    pricingModel: row.pricingModelSnapshot,
    unitPrice: row.unitPriceSnapshot,
    estimatedAmount: row.estimatedAmount,
    currency: 'INR',
    hostRespondBy: row.hostRespondBy?.toISOString() ?? null,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelledBy: row.cancelledBy,
    cancellationReason: row.cancellationReason,
    cancellationNote: row.cancellationNote,
    isLateCancellation: row.isLateCancellation,
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    checkInOpensAt: checkIn.opensAt.toISOString(),
    checkInClosesAt: checkIn.closesAt.toISOString(),
    session: toSessionDto(row, now),
    review: row.review ? toReviewDto(row.review, row.user.name) : null,
    canReview:
      viewerRole === 'DRIVER' &&
      row.status === 'COMPLETED' &&
      !row.review &&
      row.completedAt !== null &&
      now < reviewDeadline(row.completedAt),
    viewerRole,
    location: showLocation
      ? {
          addressLine: charger.addressLine,
          postalCode: charger.postalCode,
          latitude: charger.latitude.toNumber(),
          longitude: charger.longitude.toNumber(),
          accessInstructions: charger.accessInstructions,
        }
      : null,
    // The guard's link: for the driver and host while the booking is on (not for admins).
    gatePassPath:
      viewerRole !== 'ADMIN' && DRIVER_SEES_LOCATION.has(row.status) ? gatePassPath(row.id) : null,
    meter: toMeterSummary(row.meterReadings, {
      pricingModel: row.pricingModelSnapshot,
      unitPrice: row.unitPriceSnapshot,
      powerKw: charger.powerKw.toNumber(),
      startAt: row.startAt,
      endAt: row.endAt,
    }),
    events: row.events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
    isDemo: row.isDemo,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The facts notification texts are built from. */
export function noticeContext(row: BookingRow, note?: string | null): NoticeContext {
  return {
    bookingId: row.id,
    driverId: row.userId,
    hostId: row.charger.hostId,
    driverName: row.user.name,
    chargerTitle: row.charger.title,
    startAt: row.startAt,
    endAt: row.endAt,
    timezone: row.charger.timezone,
    note,
  };
}
