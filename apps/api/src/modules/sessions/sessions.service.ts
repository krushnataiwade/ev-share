import type { SessionEndReason, startSessionSchema } from '@ev-share/shared';
import type { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client';
import type { Clock } from '../../lib/clock';
import { isUniqueViolation } from '../../lib/dbErrors';
import { AppError, fieldError, forbidden, invalidTransition } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import type { BookingRow } from '../bookings/booking.mapper';
import { simulatedChargingProvider as provider } from './chargingProvider';
import { amountOf, inputsOf } from './session.mapper';

/**
 * Freezes the booking's active session, if any, in the caller's transaction: at `at` for
 * `reason`, or at its own end if it had already finished by itself.
 */
export async function endActiveSession(
  tx: Prisma.TransactionClient,
  booking: BookingRow,
  at: Date,
  reason: SessionEndReason,
): Promise<void> {
  const session = booking.session;
  if (!session || session.status !== 'ACTIVE') return;
  const final = provider.stop(inputsOf(session), booking.endAt, at, reason);
  await tx.chargingSession.updateMany({
    where: { id: session.id, status: 'ACTIVE' },
    data: {
      status: 'ENDED',
      endedAt: final.endedAt,
      endReason: final.endReason,
      finalEnergyToBatteryKwh: final.progress.energyToBatteryKwh,
      finalEnergyFromGridKwh: final.progress.energyFromGridKwh,
      finalAmount: amountOf(booking, final.progress),
    },
  });
}

/** Writes the end of a session that finished by itself (lazy, like booking transitions). */
export async function settleFinishedSession(booking: BookingRow, now: Date): Promise<boolean> {
  const session = booking.session;
  if (!session || session.status !== 'ACTIVE') return false;
  if (!provider.progress(inputsOf(session), booking.endAt, now).finished) return false;
  await prisma.$transaction((tx) => endActiveSession(tx, booking, now, 'USER_STOPPED'));
  return true;
}

/**
 * `POST /bookings/:id/session`: the driver starts the simulated session after checking in.
 * Battery levels need the booking's vehicle; without one only energy and time are shown.
 */
export async function startSession(
  booking: BookingRow,
  role: 'DRIVER' | 'HOST' | 'ADMIN',
  input: z.output<typeof startSessionSchema>,
  clock: Clock,
): Promise<void> {
  if (role !== 'DRIVER') throw forbidden('Only the driver can start charging.');
  if (booking.status !== 'CHECKED_IN') {
    throw invalidTransition(
      booking.status === 'CONFIRMED'
        ? 'Check in first.'
        : 'Charging can only start while you are checked in.',
    );
  }
  if (booking.session) throw invalidTransition('Charging has already started for this booking.');
  const hasLevels = input.startSocPct !== undefined && input.targetSocPct !== undefined;
  if (hasLevels && !booking.vehicle) {
    throw fieldError(
      'startSocPct',
      'This booking has no vehicle, so only energy and time can be shown. Leave the levels empty.',
    );
  }
  const now = clock.now();
  if (now >= booking.endAt) throw invalidTransition('The booked time has ended.');

  const vehicle = booking.vehicle
    ? {
        batteryCapacityKwh: booking.vehicle.batteryCapacityKwh.toNumber(),
        maxAcKw: booking.vehicle.maxAcKw.toNumber(),
        maxDcKw: booking.vehicle.maxDcKw?.toNumber() ?? null,
      }
    : null;
  const inputs = provider.start({
    now,
    charger: {
      chargerType: booking.charger.chargerType,
      powerKw: booking.charger.powerKw.toNumber(),
    },
    vehicle,
    socs: hasLevels
      ? { startSocPct: input.startSocPct ?? 0, targetSocPct: input.targetSocPct ?? 0 }
      : null,
    simulationSpeed: input.simulationSpeed,
  });
  try {
    await prisma.chargingSession.create({
      data: {
        bookingId: booking.id,
        mode: provider.mode,
        startedAt: inputs.startedAt,
        simulationSpeed: inputs.simulationSpeed,
        assumedPowerKw: inputs.assumedPowerKw,
        efficiency: inputs.efficiency,
        batteryCapacityKwh: inputs.battery?.capacityKwh ?? null,
        startSocPct: inputs.battery?.startSocPct ?? null,
        targetSocPct: inputs.battery?.targetSocPct ?? null,
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw invalidTransition('Charging has already started for this booking.');
    }
    throw err;
  }
}

/** `POST /bookings/:id/session/stop`: the driver stops charging; the booking stays checked in. */
export async function stopSession(
  booking: BookingRow,
  role: 'DRIVER' | 'HOST' | 'ADMIN',
  clock: Clock,
): Promise<void> {
  if (role !== 'DRIVER') throw forbidden('Only the driver can stop charging.');
  if (!booking.session || booking.session.status !== 'ACTIVE') {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Charging is not running.');
  }
  await prisma.$transaction((tx) => endActiveSession(tx, booking, clock.now(), 'USER_STOPPED'));
}
