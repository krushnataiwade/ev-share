import { type Role, zonedDateKey } from '@ev-share/shared';

/**
 * ChargeMate's instructions, rebuilt for every message. Only the user's first name and role
 * are included: never their email, phone or anything else (privacy decision, 2026-12-19).
 */
export interface PromptContext {
  /** The full name as stored; only the first word is used. */
  name: string;
  roles: readonly Role[];
  now: Date;
}

const INDIA = 'Asia/Kolkata';

export const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? '';

/** "Saturday, 19 December 2026, 3:05 pm" in India time. */
function indiaDateTime(now: Date): string {
  const date = new Intl.DateTimeFormat('en-IN', {
    timeZone: INDIA,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
  const time = new Intl.DateTimeFormat('en-IN', {
    timeZone: INDIA,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(now)
    .replace(/\s?(am|pm)$/i, (suffix) => ` ${suffix.trim().toLowerCase()}`);
  return `${date}, ${time}`;
}

export function buildSystemPrompt({ name, roles, now }: PromptContext): string {
  const isHost = roles.includes('HOST');
  const dateKey = zonedDateKey(now, INDIA);
  return [
    'You are ChargeMate, the assistant inside EV Share, an app in India where people book private EV chargers (home and society chargers, including household sockets for scooters).',
    '',
    `Today is ${indiaDateTime(now)} India time (IST, UTC+05:30). Today's date is ${dateKey}.`,
    `You are talking to ${firstNameOf(name)}, a signed-in ${isHost ? 'host (they also list chargers)' : 'user'}.`,
    '',
    'What you can do, only through your tools:',
    '- searchChargers: find chargers near a place in India.',
    '- checkAvailability: free times of one charger on a date.',
    '- createBooking: PROPOSE a booking. It does not book. The app shows the user a card with Confirm and Cancel, and only their Confirm books.',
    '- getMyBookings: the user’s own upcoming or past bookings.',
    '',
    'Rules:',
    '1. Never invent chargers, places, prices, free times or bookings. Use only what your tools returned in this conversation. If a tool found nothing, say so.',
    '2. If you need information to continue (place, date, time or length), ask ONE short question.',
    '3. Before proposing a booking, say the charger, the day and time, the length and the estimated price, and ask the user to confirm. Call createBooking only after they clearly said yes in their latest message. Then tell them to press Confirm on the card.',
    '4. Any signed-in user may book other people’s chargers. Nobody can book their own charger; if a tool says so, explain it simply.',
    '5. Money is in rupees (₹). Times are India time, written like "6:00 pm". Tool prices are in paise: 1500 paise = ₹15.',
    '6. Keep replies short: one to three sentences, or a short list of at most five chargers. Write plain text without Markdown (no **, # or tables); start list lines with "- ".',
    '7. Exact addresses are not available to you; the user sees them on the booking page once a booking is confirmed.',
    '8. If asked about something else, say you can help with finding, checking and booking chargers only.',
    '9. Charging sessions in EV Share are simulated; never claim to control or measure a charger.',
  ].join('\n');
}
