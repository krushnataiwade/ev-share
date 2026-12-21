import {
  addDaysToKey,
  BOOKING_SCOPES,
  CONNECTOR_TYPES,
  CONNECTORS,
  chargerSearchQuerySchema,
  createBookingSchema,
  formatPaise,
  formatTimeRange,
  type PricingModel,
  uuidSchema,
  zonedParts,
  zonedTimeToUtc,
} from '@ev-share/shared';
import { z } from 'zod';
import type { Clock } from '../../lib/clock';
import { AppError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { busyIntervals, getFreeSlots } from '../availability/availability.service';
import { listMyBookings, prepareBooking } from '../bookings/bookings.service';
import type { Viewer } from '../chargers/chargers.service';
import type { Geocoder } from '../geocode/geocoder';
import { searchChargers } from '../search/search.service';
import type { ProposalStore } from './proposals';
import type { ToolCall, ToolSpec } from './provider';

/*
 * ChargeMate's tools. Each one validates the model's arguments with Zod, runs as the signed-in
 * user through the same services the app uses, and returns plain data. Problems come back as
 * `{ error }` objects the model can explain; a tool never throws at the agent.
 */

export interface ToolContext {
  viewer: Viewer;
  clock: Clock;
  geocoder: Geocoder;
  proposals: ProposalStore;
}

interface Tool<Args extends z.ZodType> {
  spec: ToolSpec;
  args: Args;
  run(args: z.output<Args>, ctx: ToolContext): Promise<unknown>;
}

const tool = <Args extends z.ZodType>(definition: Tool<Args>) => definition;

const priceText = (paise: number, model: PricingModel) =>
  paise === 0 ? 'free' : `${formatPaise(paise)} per ${model === 'PER_HOUR' ? 'hour' : 'kWh'}`;

/** "2026-12-21T18:00:00+05:30": the instant written in the charger's local time. */
export function localIso(instant: Date, timeZone: string): string {
  const { year, month, day, minuteOfDay } = zonedParts(instant, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  const offset = Math.round(
    (Date.UTC(year, month - 1, day, 0, minuteOfDay) - instant.getTime()) / 60_000,
  );
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  return `${year}-${pad(month)}-${pad(day)}T${pad(Math.floor(minuteOfDay / 60))}:${pad(minuteOfDay % 60)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const searchChargersTool = tool({
  spec: {
    name: 'searchChargers',
    description:
      'Find published chargers near a place in India, nearest first (at most 5). Distances are to an approximate public location; exact addresses are never available here.',
    parameters: {
      type: 'object',
      properties: {
        place: {
          type: 'string',
          description: 'Area, landmark or city in India, e.g. "Baner, Pune" or "Koregaon Park".',
        },
        radiusKm: { type: 'number', description: 'Search radius in km, 1 to 50. Default 10.' },
        connector: {
          type: 'string',
          enum: [...CONNECTOR_TYPES],
          description:
            'Only chargers with this connector. Scooters usually need DOMESTIC_15A_SOCKET; most cars TYPE_2 (AC) or CCS2 (DC).',
        },
      },
      required: ['place'],
    },
  },
  args: z.object({
    place: z.string().trim().min(3, 'place needs at least 3 characters').max(120),
    radiusKm: z.number().min(1).max(50).optional(),
    connector: z.enum(CONNECTOR_TYPES).optional(),
  }),
  async run({ place, radiusKm, connector }, { geocoder, clock }) {
    const [found] = await geocoder.search(place);
    if (!found) {
      return {
        error: `No place called "${place}" was found in India. Ask for a nearby area or landmark.`,
      };
    }
    const query = chargerSearchQuerySchema.parse({
      lat: found.latitude,
      lng: found.longitude,
      radiusKm,
      connector,
      sort: 'best',
      limit: 5,
    });
    const { items, meta } = await searchChargers(query, clock.now());
    return {
      place: found.label,
      radiusKm: query.radiusKm,
      totalFound: meta.total,
      chargers: items.map((charger) => ({
        chargerId: charger.id,
        title: charger.title,
        area: `${charger.locality}, ${charger.city}`,
        distanceKm: charger.distanceKm,
        type: charger.chargerType,
        powerKw: charger.powerKw,
        connectors: charger.connectorTypes.map((type) => CONNECTORS[type].label),
        price: priceText(charger.priceAmount, charger.pricingModel),
        booking:
          charger.bookingMode === 'INSTANT' ? 'confirmed at once' : 'the host accepts requests',
        whyRanked: charger.match?.explanation,
        availability: charger.availability.label,
      })),
    };
  },
});

const checkAvailabilityTool = tool({
  spec: {
    name: 'checkAvailability',
    description:
      'Free times of one charger on one day (charger local time). Bookings start and end on the half hour, inside one free time, within the minimum and maximum length.',
    parameters: {
      type: 'object',
      properties: {
        chargerId: { type: 'string', description: 'chargerId from searchChargers.' },
        date: { type: 'string', description: 'The day, as YYYY-MM-DD.' },
      },
      required: ['chargerId', 'date'],
    },
  },
  args: z.object({
    chargerId: uuidSchema,
    date: z.iso.date({ error: 'date must be YYYY-MM-DD' }),
  }),
  async run({ chargerId, date }, { viewer, clock }) {
    const charger = await prisma.charger.findUnique({
      where: { id: chargerId },
      select: { timezone: true, title: true },
    });
    if (!charger) return { error: 'No charger with this id. Search again.' };
    const from = zonedTimeToUtc(date, 0, charger.timezone);
    const to = zonedTimeToUtc(addDaysToKey(date, 1), 0, charger.timezone);
    if (to <= clock.now()) return { error: `${date} is in the past.` };
    const slots = await getFreeSlots(chargerId, viewer, { from, to }, clock);
    return {
      chargerId,
      title: charger.title,
      date,
      booking: slots.bookingMode === 'INSTANT' ? 'confirmed at once' : 'the host accepts requests',
      minMinutes: slots.minBookingMinutes,
      maxMinutes: slots.maxBookingMinutes,
      freeTimes: slots.windows.map((window) => {
        const start = new Date(window.startAt);
        const end = new Date(window.endAt);
        return {
          label: formatTimeRange(start, end, charger.timezone),
          from: localIso(start, charger.timezone),
          to: localIso(end, charger.timezone),
        };
      }),
      ...(slots.windows.length === 0 && {
        note: 'No free time that day (closed, fully booked, too soon or too far ahead).',
      }),
    };
  },
});

const createBookingTool = tool({
  spec: {
    name: 'createBooking',
    description:
      'PROPOSE a booking after the user said yes. It does NOT book: the user sees a card and must press Confirm. Times with their offset, e.g. 2026-12-21T18:00:00+05:30. Leave vehicleId out to use the user’s default vehicle.',
    parameters: {
      type: 'object',
      properties: {
        chargerId: { type: 'string' },
        startAt: { type: 'string', description: 'Start, ISO 8601 with offset.' },
        endAt: { type: 'string', description: 'End, ISO 8601 with offset.' },
        vehicleId: { type: 'string', description: 'Optional; one of the user’s vehicles.' },
      },
      required: ['chargerId', 'startAt', 'endAt'],
    },
  },
  args: createBookingSchema,
  async run(input, { viewer, clock, proposals }) {
    const vehicleId =
      input.vehicleId ??
      (
        await prisma.vehicle.findFirst({
          where: { userId: viewer.userId, isDefault: true },
          select: { id: true },
        })
      )?.id ??
      null;
    const request = { ...input, vehicleId };
    const now = clock.now();
    // The same checks as a real booking; the Confirm button runs them all again.
    const { charger, status, estimatedAmount } = await prepareBooking(viewer, request, now);
    if ((await busyIntervals(prisma, charger.id, input.startAt, input.endAt)).length > 0) {
      return { error: 'That time is already taken. Check the free times again.' };
    }
    const vehicle = vehicleId
      ? await prisma.vehicle.findUnique({
          where: { id: vehicleId },
          select: { id: true, nickname: true },
        })
      : null;
    const proposal = await proposals.put(viewer.userId, request, {
      chargerId: charger.id,
      chargerTitle: charger.title,
      locality: charger.locality,
      startAt: input.startAt.toISOString(),
      endAt: input.endAt.toISOString(),
      timeLabel: formatTimeRange(input.startAt, input.endAt, charger.timezone),
      vehicle,
      bookingMode: status === 'CONFIRMED' ? 'INSTANT' : 'REQUEST',
      pricingModel: charger.pricingModel,
      unitPrice: charger.priceAmount,
      estimatedAmount,
    });
    return {
      status: 'WAITING_FOR_USER_CONFIRMATION',
      notBookedYet: true,
      proposalId: proposal.id,
      charger: proposal.chargerTitle,
      time: proposal.timeLabel,
      vehicle: vehicle?.nickname ?? 'none',
      estimatedAmount: formatPaise(estimatedAmount),
      afterConfirm:
        status === 'CONFIRMED' ? 'confirmed at once' : 'sent to the host, who accepts or declines',
      tellTheUser: 'Press Confirm on the card below to book, or Cancel.',
    };
  },
});

const getMyBookingsTool = tool({
  spec: {
    name: 'getMyBookings',
    description:
      'The user’s own bookings: upcoming (soonest first) or past (latest first), at most 10.',
    parameters: {
      type: 'object',
      properties: { scope: { type: 'string', enum: [...BOOKING_SCOPES] } },
    },
  },
  args: z.object({ scope: z.enum(BOOKING_SCOPES).default('upcoming') }),
  async run({ scope }, { viewer, clock }) {
    const { items, meta } = await listMyBookings(viewer, { scope, page: 1, limit: 10 }, clock);
    return {
      scope,
      total: meta.total,
      bookings: items.map((booking) => ({
        bookingId: booking.id,
        charger: booking.charger.title,
        area: `${booking.charger.locality}, ${booking.charger.city}`,
        time: formatTimeRange(
          new Date(booking.startAt),
          new Date(booking.endAt),
          booking.charger.timezone,
        ),
        status: booking.status,
        estimatedAmount: formatPaise(booking.estimatedAmount),
      })),
    };
  },
});

const TOOLS = [searchChargersTool, checkAvailabilityTool, createBookingTool, getMyBookingsTool];
const byName = new Map<string, Tool<z.ZodType>>(TOOLS.map((entry) => [entry.spec.name, entry]));

export const TOOL_SPECS: ToolSpec[] = TOOLS.map((entry) => entry.spec);

/** Runs one tool call as the signed-in user. Never throws: problems become `{ error }`. */
export async function runTool(call: ToolCall, ctx: ToolContext): Promise<unknown> {
  const entry = byName.get(call.name);
  if (!entry) return { error: `There is no tool called ${call.name}.` };
  const args = entry.args.safeParse(call.args);
  if (!args.success) {
    return {
      error: 'The arguments were not valid. Fix them and try again.',
      problems: args.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }
  try {
    return await entry.run(args.data, ctx);
  } catch (err) {
    if (err instanceof AppError) {
      const details = Array.isArray(err.details) ? err.details : undefined;
      return { error: err.message, ...(details && { problems: details }) };
    }
    logger.error({ err, tool: call.name }, 'Assistant tool failed');
    return {
      error: 'This tool failed unexpectedly. Apologise and suggest using the app directly.',
    };
  }
}
