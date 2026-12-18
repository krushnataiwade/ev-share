import { z } from 'zod';
import { CHARGER_TYPES, MAX_BOOKING_MINUTES, PRICING_MODELS } from '../constants/domain';

const percent = (name: string, min: number, max: number) =>
  z
    .number({ error: `Enter the ${name}` })
    .int(`Use a whole percentage for the ${name}`)
    .min(min, `The ${name} must be at least ${min}%`)
    .max(max, `The ${name} must be at most ${max}%`);

/** Input of `POST /estimates/charging`: the same ranges the estimator itself enforces. */
export const chargingEstimateInputSchema = z
  .object({
    batteryCapacityKwh: z
      .number({ error: 'Enter the battery capacity' })
      .min(1, 'The battery must be at least 1 kWh')
      .max(250, 'The battery must be at most 250 kWh'),
    startSocPct: percent('starting charge', 0, 99),
    targetSocPct: percent('target charge', 1, 100),
    chargerPowerKw: z.number().positive().max(1000),
    vehicleMaxKw: z.number().positive().max(1000).nullish(),
    chargerType: z.enum(CHARGER_TYPES),
    pricingModel: z.enum(PRICING_MODELS),
    unitPricePaise: z.number().int().min(0).max(1_000_000),
    efficiency: z.number().min(0.5).max(1).optional(),
    taperEnabled: z.boolean().optional(),
    minBookingMinutes: z.number().int().min(0).max(MAX_BOOKING_MINUTES).optional(),
    maxBookingMinutes: z.number().int().min(0).max(MAX_BOOKING_MINUTES).optional(),
  })
  .refine((input) => input.startSocPct < input.targetSocPct, {
    error: 'The target charge must be above the starting charge',
    path: ['targetSocPct'],
  });
export type ChargingEstimateRequest = z.input<typeof chargingEstimateInputSchema>;
