import type { PricingModel } from '../constants/domain';
import { TAPER_FACTOR, TAPER_START_PCT } from './estimator';

/**
 * Charging session simulation (PROJECT_CONTEXT §13). EV Share does not control or measure
 * chargers, so a session's progress is computed, never read: a pure function of the start
 * time, the demo speed and the same two-segment model as the estimator (§9). The server calls
 * it at "now"; the client only displays the result.
 */

const HOUR_MS = 60 * 60 * 1000;

export interface SimulatedBattery {
  capacityKwh: number;
  startSocPct: number;
  targetSocPct: number;
}

export interface SimulationParams {
  startedAt: Date;
  /** The booking's end: charging never continues past it. */
  bookingEndAt: Date;
  /** Demo speed: 1 = real time, 60 = one simulated hour per real minute. */
  speed: number;
  /** Grid-side power, already limited by the vehicle (as in the estimator). */
  powerKw: number;
  /** Share of grid energy that reaches the battery. */
  efficiency: number;
  /** Without battery details the session reports energy and time only (no state of charge). */
  battery: SimulatedBattery | null;
  taperEnabled?: boolean;
}

export interface SimulationProgress {
  /** Charging time simulated so far. */
  simulatedMinutes: number;
  energyToBatteryKwh: number;
  energyFromGridKwh: number;
  /** State of charge in %, or null without battery details. */
  socPct: number | null;
  /** The real moment the session ends by itself: target reached or booked time used up. */
  finishesAt: Date;
  finishReason: 'TARGET_REACHED' | 'BOOKING_ENDED';
  /** True once `finishesAt` has passed. */
  finished: boolean;
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Progress of a simulated session at `now` (before the start counts as the start). */
export function simulateSession(params: SimulationParams, now: Date): SimulationProgress {
  const { startedAt, bookingEndAt, speed, powerKw, efficiency, battery } = params;
  if (!(speed > 0) || !(powerKw > 0) || !(efficiency > 0 && efficiency <= 1)) {
    throw new RangeError('speed, power and efficiency must be positive (efficiency at most 1)');
  }
  const taperAt = params.taperEnabled === false ? 100 : TAPER_START_PCT;
  const fullRate = efficiency * powerKw; // kWh into the battery per simulated hour
  const taperRate = fullRate * TAPER_FACTOR;

  // Simulated hours: before the taper point, and in total, until the target is reached.
  let fullHours = Number.POSITIVE_INFINITY;
  let targetHours = Number.POSITIVE_INFINITY;
  if (battery) {
    const { capacityKwh: c, startSocPct: s, targetSocPct: t } = battery;
    const beforeTaper = s < taperAt ? (c * (Math.min(t, taperAt) - s)) / 100 : 0;
    const afterTaper = t > taperAt ? (c * (t - Math.max(s, taperAt))) / 100 : 0;
    fullHours = beforeTaper / fullRate;
    targetHours = fullHours + afterTaper / taperRate;
  }
  const bookedHours = Math.max(0, bookingEndAt.getTime() - startedAt.getTime()) / HOUR_MS;
  const endHours = Math.min(targetHours, bookedHours);
  const finishReason = targetHours <= bookedHours ? 'TARGET_REACHED' : 'BOOKING_ENDED';
  const finishesAt = new Date(startedAt.getTime() + (endHours / speed) * HOUR_MS);

  const elapsedHours = (Math.max(0, now.getTime() - startedAt.getTime()) / HOUR_MS) * speed;
  const hours = Math.min(elapsedHours, endHours);
  const energyToBattery = battery
    ? Math.min(hours, fullHours) * fullRate + Math.max(0, hours - fullHours) * taperRate
    : hours * fullRate;

  return {
    simulatedMinutes: Math.round(hours * 60),
    energyToBatteryKwh: round3(energyToBattery),
    energyFromGridKwh: round3(energyToBattery / efficiency),
    socPct: battery
      ? Math.min(
          battery.targetSocPct,
          Math.round((battery.startSocPct + (energyToBattery / battery.capacityKwh) * 100) * 10) /
            10,
        )
      : null,
    finishesAt,
    finishReason,
    finished: now.getTime() >= finishesAt.getTime(),
  };
}

/**
 * The simulated amount (§13): per hour, the booked time (known upfront); per kWh, the
 * simulated grid energy. Shown as "Simulated amount, no payment taken".
 */
export function sessionAmountPaise(
  pricingModel: PricingModel,
  unitPricePaise: number,
  energyFromGridKwh: number,
  bookedAmountPaise: number,
): number {
  return pricingModel === 'PER_HOUR'
    ? bookedAmountPaise
    : Math.round(energyFromGridKwh * unitPricePaise);
}
