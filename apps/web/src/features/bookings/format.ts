import {
  type BookingDto,
  type BookingStatus,
  type FreeSlotsDto,
  formatPaise,
  formatTimeRange,
  MINUTE_MS,
  zonedDateKey,
} from '@ev-share/shared';

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING: 'Waiting for host',
  CONFIRMED: 'Confirmed',
  CHECKED_IN: 'Checked in',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Declined',
  EXPIRED: 'Expired',
  NO_SHOW: 'No-show',
};

/** Badge style per status: good news, waiting, or ended. */
export const BOOKING_STATUS_TONE: Record<BookingStatus, 'default' | 'secondary' | 'outline'> = {
  PENDING: 'secondary',
  CONFIRMED: 'default',
  CHECKED_IN: 'default',
  COMPLETED: 'outline',
  CANCELLED: 'outline',
  REJECTED: 'outline',
  EXPIRED: 'outline',
  NO_SHOW: 'outline',
};

/** "Mon, 21 Dec, 6:00 pm – 7:00 pm" in the charger's time zone. */
export const bookingTime = (booking: Pick<BookingDto, 'startAt' | 'endAt' | 'charger'>) =>
  formatTimeRange(new Date(booking.startAt), new Date(booking.endAt), booking.charger.timezone);

/** "₹90" for per-hour bookings, "up to ₹540" for per-kWh ones (charged by energy used). */
export const bookingAmount = (booking: Pick<BookingDto, 'estimatedAmount' | 'pricingModel'>) =>
  booking.pricingModel === 'PER_HOUR'
    ? formatPaise(booking.estimatedAmount)
    : `up to ${formatPaise(booking.estimatedAmount)}`;

export interface DayOption {
  /** YYYY-MM-DD in the charger's time zone. */
  key: string;
  /** "Mon 21 Dec" */
  label: string;
  /** Start times (epoch ms) that leave room for the shortest booking. */
  starts: number[];
}

const dayLabels = new Map<string, Intl.DateTimeFormat>();
const dayLabel = (instant: number, timeZone: string) => {
  let formatter = dayLabels.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    dayLabels.set(timeZone, formatter);
  }
  return formatter.format(instant);
};

const timeLabels = new Map<string, Intl.DateTimeFormat>();
/** "6:30 pm" in the charger's time zone. */
export const timeLabel = (instant: number, timeZone: string) => {
  let formatter = timeLabels.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    timeLabels.set(timeZone, formatter);
  }
  return formatter.format(instant);
};

/** Free windows as bookable start times, grouped by local day. */
export function startOptions(slots: FreeSlotsDto): DayOption[] {
  const step = slots.slotMinutes * MINUTE_MS;
  const shortest = slots.minBookingMinutes * MINUTE_MS;
  const days = new Map<string, DayOption>();
  for (const window of slots.windows) {
    const end = Date.parse(window.endAt);
    for (let start = Date.parse(window.startAt); start + shortest <= end; start += step) {
      const key = zonedDateKey(new Date(start), slots.timezone);
      let day = days.get(key);
      if (!day) {
        day = { key, label: dayLabel(start, slots.timezone), starts: [] };
        days.set(key, day);
      }
      day.starts.push(start);
    }
  }
  return [...days.values()];
}

/** Booking lengths (minutes) possible from `start`: within the charger limits and the free window. */
export function lengthOptions(slots: FreeSlotsDto, start: number): number[] {
  const window = slots.windows.find(
    (w) => Date.parse(w.startAt) <= start && start < Date.parse(w.endAt),
  );
  if (!window) return [];
  const room = (Date.parse(window.endAt) - start) / MINUTE_MS;
  const longest = Math.min(room, slots.maxBookingMinutes);
  const lengths: number[] = [];
  for (let m = slots.minBookingMinutes; m <= longest; m += slots.slotMinutes) lengths.push(m);
  return lengths;
}
