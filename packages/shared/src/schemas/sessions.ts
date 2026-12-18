import { z } from 'zod';
import {
  type ChargingMode,
  type DataSource,
  type SessionEndReason,
  type SessionStatus,
  SIMULATION_SPEEDS,
} from '../constants/domain';

/** Check-in pass token: 128 random bits, base64url (PROJECT_CONTEXT §8.4). */
export const CHECK_IN_TOKEN_PATTERN = /^[\w-]{22}$/;
/** Short code a driver can read out to the host instead of showing the QR. */
export const CHECK_IN_CODE_LENGTH = 6;
/** Wrong codes allowed for one pass; after that the driver must open a new pass. */
export const MAX_CHECK_IN_ATTEMPTS = 5;

/** `POST /bookings/:id/check-in`: the QR token or the 6-digit code, exactly one. */
export const checkInSchema = z
  .object({
    token: z
      .string()
      .trim()
      .regex(CHECK_IN_TOKEN_PATTERN, 'This pass link is not valid')
      .optional(),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, `Enter the ${CHECK_IN_CODE_LENGTH}-digit code`)
      .optional(),
  })
  .refine((value) => (value.token === undefined) !== (value.code === undefined), {
    error: `Enter the ${CHECK_IN_CODE_LENGTH}-digit code`,
    path: ['code'],
  });
export type CheckInInput = z.input<typeof checkInSchema>;

/** `POST /bookings/:id/report-access-failure`: what went wrong, shown to the host. */
export const accessFailureSchema = z.object({
  note: z
    .string({ error: 'Tell the host what went wrong' })
    .trim()
    .min(5, 'Tell the host what went wrong (at least 5 characters)')
    .max(500, 'Keep it under 500 characters'),
});
export type AccessFailureInput = z.input<typeof accessFailureSchema>;

const socPct = (label: string, min: number, max: number) =>
  z
    .number({ error: `Enter the ${label} in %` })
    .int(`The ${label} must be a whole number`)
    .min(min, `The ${label} must be at least ${min}%`)
    .max(max, `The ${label} must be at most ${max}%`);

/**
 * `POST /bookings/:id/session`: start the simulated session. Battery levels need the booking's
 * vehicle; without one the session shows energy and time only.
 */
export const startSessionSchema = z
  .object({
    startSocPct: socPct('starting charge', 0, 99).optional(),
    targetSocPct: socPct('target charge', 1, 100).optional(),
    simulationSpeed: z
      .literal([...SIMULATION_SPEEDS], {
        error: `Choose a speed: ${SIMULATION_SPEEDS.join('×, ')}×`,
      })
      .default(1),
  })
  .refine((value) => (value.startSocPct === undefined) === (value.targetSocPct === undefined), {
    error: 'Enter both the starting and the target charge, or neither',
    path: ['targetSocPct'],
  })
  .refine(
    (value) =>
      value.startSocPct === undefined ||
      value.targetSocPct === undefined ||
      value.targetSocPct > value.startSocPct,
    { error: 'The target must be above the starting charge', path: ['targetSocPct'] },
  );
export type StartSessionInput = z.input<typeof startSessionSchema>;

/** `POST /bookings/:id/pass`: shown once; only hashes are stored, so a new pass replaces it. */
export interface BookingPassDto {
  bookingId: string;
  token: string;
  code: string;
  /** Check-in closes then; the pass is useless afterwards. */
  expiresAt: string;
}

export interface SessionProgressDto {
  simulatedMinutes: number;
  energyToBatteryKwh: number;
  energyFromGridKwh: number;
  socPct: number | null;
  /** Paise. Per hour: the booked time; per kWh: the simulated grid energy. No payment is taken. */
  amount: number;
}

/** A charging session. Every value is simulated (ADR-11, ADR-14). */
export interface SessionDto {
  id: string;
  bookingId: string;
  mode: ChargingMode;
  dataSource: DataSource;
  status: SessionStatus;
  simulationSpeed: number;
  startedAt: string;
  endedAt: string | null;
  endReason: SessionEndReason | null;
  /** When an active session ends by itself (target reached or booked time used up). */
  finishesAt: string;
  assumedPowerKw: number;
  efficiency: number;
  battery: { capacityKwh: number; startSocPct: number; targetSocPct: number } | null;
  /** At the time of the response while active; frozen once ended. */
  progress: SessionProgressDto;
}
