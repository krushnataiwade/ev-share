import type { ChargerType, PricingModel } from '../constants/domain';
import { SLOT_MINUTES } from '../constants/domain';

/**
 * Charging cost & time estimator (PROJECT_CONTEXT §9). A pure function shared by the API
 * (`POST /estimates/charging`) and the web calculator, so both always agree.
 * The model is deliberately simple and every assumption is returned with the result.
 */

/** Share of grid energy that reaches the battery (onboard charger and heat losses). */
export const DEFAULT_EFFICIENCY: Record<ChargerType, number> = { AC: 0.9, DC: 0.93 };
/** Above this state of charge the car draws {@link TAPER_FACTOR} of the power. */
export const TAPER_START_PCT = 80;
export const TAPER_FACTOR = 0.5;

export const ESTIMATE_DISCLAIMER =
  'This is an estimate. Real charging time and energy vary with the car’s charging curve, its onboard charger limit, battery temperature, grid voltage and the charger itself.';

export interface ChargingEstimateInput {
  batteryCapacityKwh: number;
  startSocPct: number;
  targetSocPct: number;
  chargerPowerKw: number;
  /** The car's own limit for this charger type (AC onboard charger or DC peak), if known. */
  vehicleMaxKw?: number | null;
  chargerType: ChargerType;
  pricingModel: PricingModel;
  /** Paise per hour or per kWh, depending on `pricingModel`. */
  unitPricePaise: number;
  efficiency?: number;
  taperEnabled?: boolean;
  /** The charger's booking limits; the suggested booking is kept within them. */
  minBookingMinutes?: number;
  maxBookingMinutes?: number;
}

export interface ChargingEstimate {
  effectivePowerKw: number;
  energyToBatteryKwh: number;
  energyFromGridKwh: number;
  /** Time to reach the target, rounded to the minute. */
  chargingMinutes: number;
  /** Charging time rounded up to booking slots, within the charger's limits. */
  suggestedBookingMinutes: number;
  /** True when even the longest allowed booking cannot reach the target. */
  exceedsMaxBooking: boolean;
  /** PER_HOUR: the suggested booking × hourly price. PER_KWH: grid energy × price. */
  costPaise: number;
  assumptions: {
    efficiency: number;
    taperEnabled: boolean;
    taperStartPct: number;
    taperFactor: number;
    slotMinutes: number;
    limitedBy: 'charger' | 'vehicle';
  };
  disclaimer: string;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function assertRange(name: string, value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}, got ${value}`);
  }
}

export function estimateCharging(input: ChargingEstimateInput): ChargingEstimate {
  const {
    batteryCapacityKwh: capacity,
    startSocPct: start,
    targetSocPct: target,
    chargerPowerKw,
    vehicleMaxKw,
    chargerType,
    pricingModel,
    unitPricePaise,
    taperEnabled = true,
    minBookingMinutes = SLOT_MINUTES,
    maxBookingMinutes = Number.POSITIVE_INFINITY,
  } = input;
  const efficiency = input.efficiency ?? DEFAULT_EFFICIENCY[chargerType];

  assertRange('batteryCapacityKwh', capacity, 1, 250);
  assertRange('startSocPct', start, 0, 99);
  assertRange('targetSocPct', target, 1, 100);
  if (start >= target) throw new RangeError('targetSocPct must be above startSocPct');
  assertRange('chargerPowerKw', chargerPowerKw, 0.1, 1000);
  const vehicleKw = vehicleMaxKw ?? null;
  if (vehicleKw !== null) assertRange('vehicleMaxKw', vehicleKw, 0.1, 1000);
  assertRange('efficiency', efficiency, 0.5, 1);
  if (!Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0) {
    throw new RangeError(`unitPricePaise must be a non-negative integer, got ${unitPricePaise}`);
  }

  const power = vehicleKw !== null && vehicleKw < chargerPowerKw ? vehicleKw : chargerPowerKw;
  const vehicleLimits = power !== chargerPowerKw;

  const energyToBattery = (capacity * (target - start)) / 100;
  const energyFromGrid = energyToBattery / efficiency;

  // Two segments: full power up to the taper point, reduced power above it.
  const taperAt = taperEnabled ? TAPER_START_PCT : 100;
  const beforeTaper = start < taperAt ? (capacity * (Math.min(target, taperAt) - start)) / 100 : 0;
  const afterTaper = target > taperAt ? (capacity * (target - Math.max(start, taperAt))) / 100 : 0;
  const hours = beforeTaper / efficiency / power + afterTaper / efficiency / (TAPER_FACTOR * power);
  const exactMinutes = hours * 60;

  const slots = Math.ceil(exactMinutes / SLOT_MINUTES - 1e-9) * SLOT_MINUTES;
  const wanted = Math.max(minBookingMinutes, slots);
  const suggestedBookingMinutes = Math.min(wanted, maxBookingMinutes);

  const costPaise = Math.round(
    pricingModel === 'PER_HOUR'
      ? (suggestedBookingMinutes / 60) * unitPricePaise
      : energyFromGrid * unitPricePaise,
  );

  return {
    effectivePowerKw: power,
    energyToBatteryKwh: round2(energyToBattery),
    energyFromGridKwh: round2(energyFromGrid),
    chargingMinutes: Math.round(exactMinutes),
    suggestedBookingMinutes,
    exceedsMaxBooking: wanted > maxBookingMinutes,
    costPaise,
    assumptions: {
      efficiency,
      taperEnabled,
      taperStartPct: TAPER_START_PCT,
      taperFactor: TAPER_FACTOR,
      slotMinutes: SLOT_MINUTES,
      limitedBy: vehicleLimits ? 'vehicle' : 'charger',
    },
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}
