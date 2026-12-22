import type {
  AuthSession,
  AuthUser,
  BookingDto,
  ChargerDto,
  ChargerSummaryDto,
  SessionDto,
} from '@ev-share/shared';

export const testUser: AuthUser = {
  id: '0b6f6a3e-8f1c-4f7a-9a7e-2f4c1d2e3f40',
  email: 'asha@example.com',
  name: 'Asha Rao',
  phone: null,
  roles: ['USER'],
  status: 'ACTIVE',
  createdAt: '2026-12-18T00:00:00.000Z',
};

export function testSession(accessToken = 'access-1'): AuthSession {
  return {
    user: testUser,
    accessToken,
    accessTokenExpiresAt: '2026-12-18T00:15:00.000Z',
  };
}

/** A JSON response in the API envelope format. */
export function envelope(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const ok = (data: unknown, status = 200) => envelope(status, { success: true, data });

export const fail = (status: number, code: string, message: string, details?: unknown) =>
  envelope(status, { success: false, error: { code, message, details } });

/** A draft home charger as its host sees it, with the private details. */
export const testCharger: ChargerDto = {
  id: '5c1e9f7a-2b3d-4e6f-8a9b-0c1d2e3f4a5b',
  host: {
    id: '7a8b9c0d-1e2f-4a3b-8c5d-6e7f8a9b0c1d',
    displayName: 'Asha',
    verificationStatus: 'UNVERIFIED',
  },
  title: 'Home wallbox in Baner',
  description: 'A 7.4 kW wallbox in a covered society parking bay.',
  locality: 'Baner',
  city: 'Pune',
  state: 'Maharashtra',
  approxLatitude: 18.5605,
  approxLongitude: 73.7869,
  timezone: 'Asia/Kolkata',
  chargerType: 'AC',
  powerKw: 7.4,
  connectorTypes: ['TYPE_2'],
  pricingModel: 'PER_HOUR',
  priceAmount: 8000,
  currency: 'INR',
  bookingMode: 'REQUEST',
  minBookingMinutes: 60,
  maxBookingMinutes: 240,
  amenities: ['COVERED_PARKING'],
  safetyInstructions: null,
  status: 'DRAFT',
  verificationStatus: 'UNVERIFIED',
  hostConfirmedAvailableAt: null,
  isDemo: false,
  availabilityRules: [],
  images: [],
  privateDetails: {
    addressLine: 'B-204, Green Meadows, Baner Road',
    postalCode: '411045',
    latitude: 18.559,
    longitude: 73.7868,
    accessInstructions: 'Ask the guard for bay 14.',
  },
  loadGuard: null,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
};

/** A search result near Baner, Pune. */
export const testSummary: ChargerSummaryDto = {
  id: testCharger.id,
  title: testCharger.title,
  locality: 'Baner',
  city: 'Pune',
  approxLatitude: 18.5605,
  approxLongitude: 73.7869,
  distanceKm: 0.2,
  chargerType: 'AC',
  powerKw: 7.4,
  connectorTypes: ['TYPE_2'],
  pricingModel: 'PER_HOUR',
  priceAmount: 8000,
  estimatedHourlyCostPaise: 8000,
  bookingMode: 'REQUEST',
  coverImageUrl: null,
  host: { displayName: 'Asha', verificationStatus: 'UNVERIFIED' },
  verificationStatus: 'UNVERIFIED',
  isDemo: false,
  rating: null,
  reliability: {
    score: null,
    display: 'NEW',
    band: null,
    sampleSize: 0,
    completed: 0,
    factors: [],
  },
  availability: {
    level: 'SCHEDULED_ONLY',
    label: 'Scheduled availability (not recently confirmed)',
  },
  match: null,
};

/** A confirmed one-hour booking of testCharger, Mon 21 Dec 2026, 6–7 pm in India. */
export const testBooking: BookingDto = {
  id: 'b0c1d2e3-f4a5-4b6c-8d7e-9f0a1b2c3d4e',
  status: 'CONFIRMED',
  startAt: '2026-12-21T12:30:00.000Z',
  endAt: '2026-12-21T13:30:00.000Z',
  charger: {
    id: testCharger.id,
    title: testCharger.title,
    locality: testCharger.locality,
    city: testCharger.city,
    timezone: 'Asia/Kolkata',
    chargerType: 'AC',
    powerKw: 7.4,
    coverImageUrl: null,
    host: { id: testCharger.host.id, displayName: testCharger.host.displayName },
  },
  driver: { id: testUser.id, name: testUser.name },
  vehicle: null,
  pricingModel: 'PER_HOUR',
  unitPrice: 8000,
  estimatedAmount: 8000,
  currency: 'INR',
  hostRespondBy: null,
  respondedAt: '2026-12-20T10:00:00.000Z',
  cancelledAt: null,
  cancelledBy: null,
  cancellationReason: null,
  cancellationNote: null,
  isLateCancellation: false,
  checkedInAt: null,
  completedAt: null,
  checkInOpensAt: '2026-12-21T12:15:00.000Z',
  checkInClosesAt: '2026-12-21T12:45:00.000Z',
  session: null,
  viewerRole: 'DRIVER',
  location: {
    addressLine: 'B-204, Green Meadows, Baner Road',
    postalCode: '411045',
    latitude: 18.559,
    longitude: 73.7868,
    accessInstructions: 'Ask the guard for bay 14.',
  },
  events: [
    {
      fromStatus: null,
      toStatus: 'CONFIRMED',
      actorType: 'USER',
      note: null,
      createdAt: '2026-12-20T10:00:00.000Z',
    },
  ],
  review: null,
  canReview: false,
  gatePassPath: `/gate/b0c1d2e3-f4a5-4b6c-8d7e-9f0a1b2c3d4e/${'s'.repeat(22)}`,
  meter: { start: null, end: null, energyKwh: null, amount: null, warning: null },
  isDemo: false,
  createdAt: '2026-12-20T10:00:00.000Z',
};

/** A simulated scooter session on testBooking, 60× demo speed, one simulated hour in. */
export const testChargingSession: SessionDto = {
  id: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
  bookingId: testBooking.id,
  mode: 'SIMULATED',
  dataSource: 'SIMULATED',
  status: 'ACTIVE',
  simulationSpeed: 60,
  startedAt: '2026-12-21T12:30:00.000Z',
  endedAt: null,
  endReason: null,
  finishesAt: '2026-12-21T12:33:55.000Z',
  assumedPowerKw: 0.58,
  efficiency: 0.9,
  battery: { capacityKwh: 3.4, startSocPct: 20, targetSocPct: 80 },
  progress: {
    simulatedMinutes: 60,
    energyToBatteryKwh: 0.522,
    energyFromGridKwh: 0.58,
    socPct: 35.4,
    amount: 8000,
  },
};
