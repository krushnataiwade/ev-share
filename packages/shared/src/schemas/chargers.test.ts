import { describe, expect, it } from 'vitest';
import {
  availabilityRulesSchema,
  type CreateChargerInput,
  createChargerSchema,
  updateChargerSchema,
} from './chargers';

const homeCharger: CreateChargerInput = {
  title: 'Covered parking spot, Type 2',
  description: 'A 7.4 kW wallbox in a covered society parking, easy access from the gate.',
  addressLine: 'B-204, Green Meadows, Baner Road',
  locality: 'Baner',
  city: 'Pune',
  state: 'Maharashtra',
  postalCode: '411045',
  latitude: 18.559,
  longitude: 73.7868,
  chargerType: 'AC',
  powerKw: 7.4,
  connectorTypes: ['TYPE_2'],
  pricingModel: 'PER_HOUR',
  priceAmount: 9000,
};

const issues = (result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => result.error?.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) ?? [];

describe('createChargerSchema', () => {
  it('accepts a realistic home charger and leaves defaults to the database', () => {
    const parsed = createChargerSchema.parse(homeCharger);
    expect(parsed).toMatchObject(homeCharger);
    expect(parsed.bookingMode).toBeUndefined();
    expect(parsed.accessInstructions).toBeUndefined();
  });

  it('rejects connectors that the charger type cannot offer', () => {
    const result = createChargerSchema.safeParse({
      ...homeCharger,
      connectorTypes: ['TYPE_2', 'CCS2'],
    });
    expect(issues(result)).toEqual(['connectorTypes.1: CCS2 is not offered on AC chargers']);
  });

  it('accepts GB/T on both AC and DC chargers', () => {
    expect(
      createChargerSchema.safeParse({ ...homeCharger, connectorTypes: ['GB_T'] }).success,
    ).toBe(true);
    expect(
      createChargerSchema.safeParse({
        ...homeCharger,
        chargerType: 'DC',
        powerKw: 60,
        connectorTypes: ['GB_T', 'CCS2'],
      }).success,
    ).toBe(true);
  });

  it('caps AC power at 50 kW', () => {
    expect(issues(createChargerSchema.safeParse({ ...homeCharger, powerKw: 60 }))).toEqual([
      'powerKw: AC chargers deliver at most 50 kW',
    ]);
  });

  it('validates PIN code, coordinates and price', () => {
    const result = createChargerSchema.safeParse({
      ...homeCharger,
      postalCode: '011045',
      latitude: 91,
      priceAmount: 12.5,
    });
    expect(issues(result)).toEqual([
      'postalCode: Enter a valid 6-digit PIN code',
      'latitude: Latitude must be between -90 and 90',
      'priceAmount: Price must be in whole paise',
    ]);
  });

  it('requires booking lengths on the 30-minute grid with min ≤ max', () => {
    expect(
      issues(createChargerSchema.safeParse({ ...homeCharger, minBookingMinutes: 45 })),
    ).toEqual(['minBookingMinutes: Use steps of 30 minutes']);
    expect(
      issues(
        createChargerSchema.safeParse({
          ...homeCharger,
          minBookingMinutes: 240,
          maxBookingMinutes: 120,
        }),
      ),
    ).toEqual([
      'maxBookingMinutes: The maximum booking length must not be shorter than the minimum',
    ]);
  });

  it('rejects unknown time zones and amenities', () => {
    expect(
      createChargerSchema.safeParse({ ...homeCharger, timezone: 'Mars/Olympus' }).success,
    ).toBe(false);
    expect(
      createChargerSchema.safeParse({ ...homeCharger, timezone: 'Asia/Kolkata' }).success,
    ).toBe(true);
    expect(createChargerSchema.safeParse({ ...homeCharger, amenities: ['JACUZZI'] }).success).toBe(
      false,
    );
  });
});

describe('updateChargerSchema', () => {
  it('accepts a single field and rejects an empty update', () => {
    expect(updateChargerSchema.parse({ priceAmount: 8000 })).toEqual({ priceAmount: 8000 });
    expect(updateChargerSchema.safeParse({}).success).toBe(false);
  });
});

describe('availabilityRulesSchema', () => {
  const evening = { dayOfWeek: 1, startMinute: 18 * 60, endMinute: 22 * 60 };

  it('accepts a weekly schedule, including back-to-back windows and an empty week', () => {
    const rules = [
      evening,
      { dayOfWeek: 1, startMinute: 22 * 60, endMinute: 24 * 60 },
      { dayOfWeek: 2, startMinute: 0, endMinute: 6 * 60 },
    ];
    expect(availabilityRulesSchema.parse({ rules }).rules).toHaveLength(3);
    expect(availabilityRulesSchema.parse({ rules: [] }).rules).toEqual([]);
  });

  it('rejects overlapping windows on the same day, pointing at the later one', () => {
    const result = availabilityRulesSchema.safeParse({
      rules: [{ dayOfWeek: 1, startMinute: 20 * 60, endMinute: 23 * 60 }, evening],
    });
    expect(issues(result)).toEqual(['rules.0: Overlaps another Monday window']);
  });

  it('rejects windows that end before they start or are off the grid', () => {
    expect(
      availabilityRulesSchema.safeParse({
        rules: [{ dayOfWeek: 1, startMinute: 600, endMinute: 600 }],
      }).success,
    ).toBe(false);
    expect(
      availabilityRulesSchema.safeParse({
        rules: [{ dayOfWeek: 1, startMinute: 610, endMinute: 700 }],
      }).success,
    ).toBe(false);
    expect(
      availabilityRulesSchema.safeParse({
        rules: [{ dayOfWeek: 7, startMinute: 0, endMinute: 60 }],
      }).success,
    ).toBe(false);
  });
});
