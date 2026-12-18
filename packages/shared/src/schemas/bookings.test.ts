import { describe, expect, it } from 'vitest';
import {
  availabilityQuerySchema,
  bookingListQuerySchema,
  bookingNoteSchema,
  createBookingSchema,
  idempotencyKeySchema,
} from './bookings';

const chargerId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const paths = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join('.')) ?? [];

describe('booking schemas', () => {
  it('reads instants with an offset and turns them into dates', () => {
    const parsed = createBookingSchema.parse({
      chargerId,
      startAt: '2026-12-21T18:00:00+05:30',
      endAt: '2026-12-21T13:30:00Z',
    });
    expect(parsed.startAt.toISOString()).toBe('2026-12-21T12:30:00.000Z');
    expect(parsed.endAt.toISOString()).toBe('2026-12-21T13:30:00.000Z');
  });

  it('needs an offset, an end after the start and real ids', () => {
    expect(
      paths(
        createBookingSchema.safeParse({
          chargerId: 'x',
          startAt: '2026-12-21T18:00:00',
          endAt: '2026-12-21T18:00:00Z',
          vehicleId: 'y',
        }),
      ),
    ).toEqual(['chargerId', 'startAt', 'vehicleId']);
    expect(
      paths(
        createBookingSchema.safeParse({
          chargerId,
          startAt: '2026-12-21T18:00:00Z',
          endAt: '2026-12-21T18:00:00Z',
        }),
      ),
    ).toEqual(['endAt']);
  });

  it('checks idempotency keys and notes', () => {
    expect(idempotencyKeySchema.parse(undefined)).toBeUndefined();
    expect(idempotencyKeySchema.safeParse('short').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('3f1c2a9e-key_ok').success).toBe(true);
    expect(idempotencyKeySchema.safeParse('has space in it').success).toBe(false);
    expect(bookingNoteSchema.parse({ note: '  ' })).toEqual({ note: null });
    expect(bookingNoteSchema.safeParse({ note: 'x'.repeat(501) }).success).toBe(false);
  });

  it('fills query defaults, also for blank values', () => {
    expect(bookingListQuerySchema.parse({ scope: '', page: '' })).toEqual({
      scope: 'upcoming',
      page: 1,
      limit: 20,
    });
    expect(availabilityQuerySchema.parse({ from: '', to: '' })).toEqual({});
    expect(
      paths(
        availabilityQuerySchema.safeParse({
          from: '2026-12-22T00:00:00Z',
          to: '2026-12-21T00:00:00Z',
        }),
      ),
    ).toEqual(['to']);
  });
});
