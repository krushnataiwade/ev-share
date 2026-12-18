/**
 * Wall-clock helpers for a charger's time zone (IANA name, e.g. `Asia/Kolkata`), built on
 * `Intl` so the API (running in UTC) and every browser agree. Weekly schedules are stored in
 * the charger's local time; bookings are stored as instants.
 */

export const MINUTE_MS = 60_000;
export const DAY_MINUTES = 1440;

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  /** 0 = Sunday, like `Date#getDay()`. */
  dayOfWeek: number;
  minuteOfDay: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The local calendar date and time of an instant in a time zone. */
export function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const values: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(instant)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  const year = values.year ?? 0;
  const month = values.month ?? 1;
  const day = values.day ?? 1;
  return {
    year,
    month,
    day,
    dayOfWeek: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    minuteOfDay: (values.hour ?? 0) * 60 + (values.minute ?? 0),
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

/** `YYYY-MM-DD` of an instant in a time zone. */
export function zonedDateKey(instant: Date, timeZone: string): string {
  const { year, month, day } = zonedParts(instant, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseDateKey(dateKey: string): [number, number, number] {
  const [year = 0, month = 1, day = 1] = dateKey.split('-').map(Number);
  return [year, month, day];
}

/** Adds whole days to a `YYYY-MM-DD` date. */
export function addDaysToKey(dateKey: string, days: number): string {
  const [year, month, day] = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Day of week (0 = Sunday) of a `YYYY-MM-DD` date. */
export function dayOfWeekOfKey(dateKey: string): number {
  const [year, month, day] = parseDateKey(dateKey);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Minutes the zone is ahead of UTC at an instant (+330 for India). */
function offsetMinutes(instant: number, timeZone: string): number {
  const floored = Math.floor(instant / MINUTE_MS) * MINUTE_MS;
  const p = zonedParts(new Date(floored), timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, 0, p.minuteOfDay);
  return Math.round((asUtc - floored) / MINUTE_MS);
}

/**
 * The instant at which the clock in `timeZone` shows `minuteOfDay` on `dateKey`. Minute 1440
 * means midnight at the end of that day. For a zone with daylight saving, a time skipped by
 * the change resolves to the instant just after it.
 */
export function zonedTimeToUtc(dateKey: string, minuteOfDay: number, timeZone: string): Date {
  const [year, month, day] = parseDateKey(dateKey);
  const wall = Date.UTC(year, month - 1, day, 0, minuteOfDay);
  const first = wall - offsetMinutes(wall, timeZone) * MINUTE_MS;
  const second = wall - offsetMinutes(first, timeZone) * MINUTE_MS;
  return new Date(second);
}

const rangeFormatters = new Map<string, { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat }>();

function formattersFor(timeZone: string) {
  let formatters = rangeFormatters.get(timeZone);
  if (!formatters) {
    formatters = {
      day: new Intl.DateTimeFormat('en-IN', {
        timeZone,
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
      time: new Intl.DateTimeFormat('en-IN', {
        timeZone,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }),
    };
    rangeFormatters.set(timeZone, formatters);
  }
  return formatters;
}

/** "Mon, 21 Dec, 6:00 pm" in the given time zone. */
export function formatInstant(instant: Date, timeZone: string): string {
  const { day, time } = formattersFor(timeZone);
  return `${day.format(instant)}, ${time.format(instant)}`;
}

/**
 * "Mon, 21 Dec, 6:00 pm – 7:30 pm" in the charger's time zone (the end gets its own date when
 * it falls on another day). Used for notification texts and the web app alike.
 */
export function formatTimeRange(start: Date, end: Date, timeZone: string): string {
  const { day, time } = formattersFor(timeZone);
  const startText = formatInstant(start, timeZone);
  // A range ending at midnight reads better as "… – 12:00 am" on the same line.
  const lastMinute = new Date(end.getTime() - MINUTE_MS);
  const sameDay = zonedDateKey(start, timeZone) === zonedDateKey(lastMinute, timeZone);
  const endText = sameDay ? time.format(end) : `${day.format(end)}, ${time.format(end)}`;
  return `${startText} – ${endText}`;
}

/** The first instant at or after `instant` that falls on the local `slotMinutes` grid. */
export function ceilToSlot(instant: Date, timeZone: string, slotMinutes: number): Date {
  const wholeMinute = Math.ceil(instant.getTime() / MINUTE_MS) * MINUTE_MS;
  const minute = zonedParts(new Date(wholeMinute), timeZone).minuteOfDay;
  const extra = (slotMinutes - (minute % slotMinutes)) % slotMinutes;
  return new Date(wholeMinute + extra * MINUTE_MS);
}
