import { formatTimeRange, type NotificationType } from '@ev-share/shared';

/** What a notification needs to know about the booking it reports. */
export interface NoticeContext {
  bookingId: string;
  driverId: string;
  hostId: string;
  driverName: string;
  chargerTitle: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  note?: string | null;
}

export interface Notice {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  bookingId: string;
}

const when = (c: NoticeContext) => formatTimeRange(c.startAt, c.endAt, c.timezone);

const withNote = (text: string, note?: string | null) => (note ? `${text} Note: “${note}”` : text);

/**
 * The in-app notifications for one lifecycle event, addressed to the driver, the host or
 * both. Texts are plain and factual; times are in the charger's time zone.
 */
export const notices = {
  requested: (c: NoticeContext): Notice[] => [
    {
      userId: c.hostId,
      type: 'BOOKING_REQUESTED',
      title: 'New booking request',
      body: `${c.driverName} asks to book ${c.chargerTitle}, ${when(c)}. Please accept or decline.`,
      bookingId: c.bookingId,
    },
  ],
  instantBooked: (c: NoticeContext): Notice[] => [
    {
      userId: c.driverId,
      type: 'BOOKING_CONFIRMED',
      title: 'Booking confirmed',
      body: `${c.chargerTitle}, ${when(c)}. The exact address is on the booking page.`,
      bookingId: c.bookingId,
    },
    {
      userId: c.hostId,
      type: 'BOOKING_CONFIRMED',
      title: 'New booking',
      body: `${c.driverName} booked ${c.chargerTitle}, ${when(c)}.`,
      bookingId: c.bookingId,
    },
  ],
  approved: (c: NoticeContext): Notice[] => [
    {
      userId: c.driverId,
      type: 'BOOKING_CONFIRMED',
      title: 'Request accepted',
      body: `${c.chargerTitle}, ${when(c)}. The exact address is on the booking page.`,
      bookingId: c.bookingId,
    },
  ],
  rejected: (c: NoticeContext): Notice[] => [
    {
      userId: c.driverId,
      type: 'BOOKING_REJECTED',
      title: 'Request declined',
      body: withNote(`The host declined your request for ${c.chargerTitle}, ${when(c)}.`, c.note),
      bookingId: c.bookingId,
    },
  ],
  cancelledByDriver: (c: NoticeContext): Notice[] => [
    {
      userId: c.hostId,
      type: 'BOOKING_CANCELLED',
      title: 'Booking cancelled',
      body: withNote(`${c.driverName} cancelled ${c.chargerTitle}, ${when(c)}.`, c.note),
      bookingId: c.bookingId,
    },
  ],
  cancelledByHost: (c: NoticeContext): Notice[] => [
    {
      userId: c.driverId,
      type: 'BOOKING_CANCELLED',
      title: 'Booking cancelled by the host',
      body: withNote(`The host cancelled ${c.chargerTitle}, ${when(c)}.`, c.note),
      bookingId: c.bookingId,
    },
  ],
  cancelledByAdmin: (c: NoticeContext): Notice[] =>
    [c.driverId, c.hostId].map((userId) => ({
      userId,
      type: 'BOOKING_CANCELLED' as const,
      title: 'Booking cancelled by EV Share',
      body: withNote(`${c.chargerTitle}, ${when(c)} was cancelled by an administrator.`, c.note),
      bookingId: c.bookingId,
    })),
  expired: (c: NoticeContext): Notice[] => [
    {
      userId: c.driverId,
      type: 'BOOKING_EXPIRED',
      title: 'Request expired',
      body: `The host did not answer your request for ${c.chargerTitle}, ${when(c)} in time.`,
      bookingId: c.bookingId,
    },
    {
      userId: c.hostId,
      type: 'BOOKING_EXPIRED',
      title: 'Request expired',
      body: `${c.driverName}'s request for ${c.chargerTitle}, ${when(c)} expired without an answer.`,
      bookingId: c.bookingId,
    },
  ],
  noShow: (c: NoticeContext): Notice[] => [
    {
      userId: c.driverId,
      type: 'NO_SHOW',
      title: 'Marked as a no-show',
      body: `You did not check in for ${c.chargerTitle}, ${when(c)}. Repeated no-shows limit future bookings.`,
      bookingId: c.bookingId,
    },
    {
      userId: c.hostId,
      type: 'NO_SHOW',
      title: 'Driver did not arrive',
      body: `${c.driverName} did not check in for ${c.chargerTitle}, ${when(c)}. The slot is free again.`,
      bookingId: c.bookingId,
    },
  ],
  /** Tells the side that did not check in. */
  checkedIn: (c: NoticeContext, by: 'DRIVER' | 'HOST'): Notice[] => [
    by === 'DRIVER'
      ? {
          userId: c.hostId,
          type: 'BOOKING_CHECKED_IN',
          title: 'Driver checked in',
          body: `${c.driverName} checked in at ${c.chargerTitle}, ${when(c)}.`,
          bookingId: c.bookingId,
        }
      : {
          userId: c.driverId,
          type: 'BOOKING_CHECKED_IN',
          title: 'Checked in',
          body: `The host checked you in at ${c.chargerTitle}, ${when(c)}.`,
          bookingId: c.bookingId,
        },
  ],
  /** Tells the side that did not check out. */
  checkedOut: (c: NoticeContext, by: 'DRIVER' | 'HOST'): Notice[] => [
    by === 'DRIVER'
      ? {
          userId: c.hostId,
          type: 'BOOKING_COMPLETED',
          title: 'Driver checked out',
          body: `${c.driverName} finished at ${c.chargerTitle}, ${when(c)}.`,
          bookingId: c.bookingId,
        }
      : {
          userId: c.driverId,
          type: 'BOOKING_COMPLETED',
          title: 'Booking completed',
          body: `The host checked you out at ${c.chargerTitle}, ${when(c)}.`,
          bookingId: c.bookingId,
        },
  ],
  accessFailure: (c: NoticeContext): Notice[] => [
    {
      userId: c.hostId,
      type: 'BOOKING_CANCELLED',
      title: 'Driver could not reach the charger',
      body: withNote(
        `${c.driverName} reported they could not use ${c.chargerTitle}, ${when(c)}. The booking is cancelled.`,
        c.note,
      ),
      bookingId: c.bookingId,
    },
  ],
  completed: (c: NoticeContext): Notice[] => [
    {
      userId: c.driverId,
      type: 'BOOKING_COMPLETED',
      title: 'Booking completed',
      body: `${c.chargerTitle}, ${when(c)} has ended. How was it? You can leave a review for 14 days.`,
      bookingId: c.bookingId,
    },
  ],
};
