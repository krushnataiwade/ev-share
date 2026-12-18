import { type SessionDto, sessionAmountPaise, type SimulationProgress } from '@ev-share/shared';
import type { BookingRow } from '../bookings/booking.mapper';
import { type SessionInputs, simulatedChargingProvider as provider } from './chargingProvider';

type SessionRow = NonNullable<BookingRow['session']>;

/** Stored inputs as plain numbers for the provider. */
export function inputsOf(session: SessionRow): SessionInputs {
  return {
    startedAt: session.startedAt,
    simulationSpeed: session.simulationSpeed,
    assumedPowerKw: session.assumedPowerKw.toNumber(),
    efficiency: session.efficiency.toNumber(),
    battery:
      session.batteryCapacityKwh && session.startSocPct !== null && session.targetSocPct !== null
        ? {
            capacityKwh: session.batteryCapacityKwh.toNumber(),
            startSocPct: session.startSocPct,
            targetSocPct: session.targetSocPct,
          }
        : null,
  };
}

export const amountOf = (booking: BookingRow, progress: SimulationProgress) =>
  sessionAmountPaise(
    booking.pricingModelSnapshot,
    booking.unitPriceSnapshot,
    progress.energyFromGridKwh,
    booking.estimatedAmount,
  );

/**
 * The session as of `now`. An active session that has finished by itself (target reached or
 * booked time used up) is shown as ended with the values it will be frozen with, so the
 * answer never depends on whether the database has caught up yet.
 */
export function toSessionDto(booking: BookingRow, now: Date): SessionDto | null {
  const session = booking.session;
  if (!session) return null;
  const inputs = inputsOf(session);
  const base = {
    id: session.id,
    bookingId: booking.id,
    mode: session.mode,
    dataSource: session.dataSource,
    simulationSpeed: session.simulationSpeed,
    startedAt: session.startedAt.toISOString(),
    assumedPowerKw: inputs.assumedPowerKw,
    efficiency: inputs.efficiency,
    battery: inputs.battery,
  };

  if (session.status === 'ENDED' && session.endedAt) {
    const progress = provider.progress(inputs, booking.endAt, session.endedAt);
    return {
      ...base,
      status: 'ENDED',
      endedAt: session.endedAt.toISOString(),
      endReason: session.endReason,
      finishesAt: session.endedAt.toISOString(),
      progress: {
        simulatedMinutes: progress.simulatedMinutes,
        energyToBatteryKwh: session.finalEnergyToBatteryKwh?.toNumber() ?? 0,
        energyFromGridKwh: session.finalEnergyFromGridKwh?.toNumber() ?? 0,
        socPct: progress.socPct,
        amount: session.finalAmount ?? 0,
      },
    };
  }

  const live = provider.progress(inputs, booking.endAt, now);
  const final = live.finished ? provider.stop(inputs, booking.endAt, now, 'USER_STOPPED') : null;
  const progress = final?.progress ?? live;
  return {
    ...base,
    status: final ? 'ENDED' : 'ACTIVE',
    endedAt: final ? final.endedAt.toISOString() : null,
    endReason: final ? final.endReason : null,
    finishesAt: live.finishesAt.toISOString(),
    progress: {
      simulatedMinutes: progress.simulatedMinutes,
      energyToBatteryKwh: progress.energyToBatteryKwh,
      energyFromGridKwh: progress.energyFromGridKwh,
      socPct: progress.socPct,
      amount: amountOf(booking, progress),
    },
  };
}
