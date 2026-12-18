import type { BookingDto } from '@ev-share/shared';

/**
 * The QR code is a normal link to the booking page, so the host can scan it with any phone
 * camera; signed in as the host, the page offers to check the driver in.
 */
export const passLink = (bookingId: string, token: string) =>
  `${window.location.origin}/bookings/${bookingId}?pass=${encodeURIComponent(token)}`;

export type CheckInPhase = 'before' | 'open' | 'closed';

export function checkInPhase(
  booking: Pick<BookingDto, 'checkInOpensAt' | 'checkInClosesAt'>,
  now: number,
): CheckInPhase {
  if (now < Date.parse(booking.checkInOpensAt)) return 'before';
  return now <= Date.parse(booking.checkInClosesAt) ? 'open' : 'closed';
}
