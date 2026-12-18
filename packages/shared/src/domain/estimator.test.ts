import { describe, expect, it } from 'vitest';
import { chargingEstimateInputSchema } from '../schemas/estimates';
import { type ChargingEstimateInput, ESTIMATE_DISCLAIMER, estimateCharging } from './estimator';

/** PROJECT_CONTEXT §9 worked example. */
const worked: ChargingEstimateInput = {
  batteryCapacityKwh: 30,
  startSocPct: 20,
  targetSocPct: 80,
  chargerPowerKw: 7.4,
  vehicleMaxKw: 7.2,
  chargerType: 'AC',
  pricingModel: 'PER_KWH',
  unitPricePaise: 1500,
  efficiency: 0.9,
};

describe('estimateCharging', () => {
  it('matches the worked example: 18 kWh into the battery, 20 kWh from the grid, 2 h 47 min, ₹300', () => {
    const estimate = estimateCharging(worked);
    expect(estimate.effectivePowerKw).toBe(7.2);
    expect(estimate.assumptions.limitedBy).toBe('vehicle');
    expect(estimate.energyToBatteryKwh).toBe(18);
    expect(estimate.energyFromGridKwh).toBe(20);
    expect(estimate.chargingMinutes).toBe(167); // 2.78 h
    expect(estimate.costPaise).toBe(30_000);
    expect(estimate.suggestedBookingMinutes).toBe(180); // rounded up to 30-minute slots
    expect(estimate.disclaimer).toBe(ESTIMATE_DISCLAIMER);
  });

  it('uses the charger power when the car can take more, and the default efficiency per type', () => {
    const estimate = estimateCharging({ ...worked, vehicleMaxKw: 11, efficiency: undefined });
    expect(estimate.effectivePowerKw).toBe(7.4);
    expect(estimate.assumptions.limitedBy).toBe('charger');
    expect(estimate.assumptions.efficiency).toBe(0.9);
    expect(estimateCharging({ ...worked, chargerType: 'DC' }).assumptions.efficiency).toBe(0.9);
    expect(
      estimateCharging({ ...worked, chargerType: 'DC', efficiency: undefined }).assumptions
        .efficiency,
    ).toBe(0.93);
  });

  it('charges at half power above 80 % unless the taper is switched off', () => {
    const base = {
      ...worked,
      batteryCapacityKwh: 50,
      chargerPowerKw: 10,
      vehicleMaxKw: null,
      efficiency: 0.93,
    };
    // 50→80 %: 15 kWh at 10 kW; 80→100 %: 10 kWh at 5 kW.
    const tapered = estimateCharging({ ...base, startSocPct: 50, targetSocPct: 100 });
    expect(tapered.chargingMinutes).toBe(Math.round((15 / 0.93 / 10 + 10 / 0.93 / 5) * 60)); // 226
    const flat = estimateCharging({
      ...base,
      startSocPct: 50,
      targetSocPct: 100,
      taperEnabled: false,
    });
    expect(flat.chargingMinutes).toBe(Math.round((25 / 0.93 / 10) * 60)); // 161
    // Entirely above the taper point: all at half power.
    const top = estimateCharging({ ...base, startSocPct: 85, targetSocPct: 95 });
    expect(top.chargingMinutes).toBe(Math.round((5 / 0.93 / 5) * 60));
    // Energy does not depend on the taper.
    expect(tapered.energyFromGridKwh).toBe(flat.energyFromGridKwh);
  });

  it('prices per-hour chargers by the suggested booking, kept within the charger limits', () => {
    const perHour = { ...worked, pricingModel: 'PER_HOUR' as const, unitPricePaise: 8000 };
    expect(estimateCharging(perHour).costPaise).toBe(24_000); // 3 h × ₹80

    const longMinimum = estimateCharging({ ...perHour, minBookingMinutes: 240 });
    expect(longMinimum.suggestedBookingMinutes).toBe(240);
    expect(longMinimum.costPaise).toBe(32_000);

    const shortMaximum = estimateCharging({ ...perHour, maxBookingMinutes: 120 });
    expect(shortMaximum.suggestedBookingMinutes).toBe(120);
    expect(shortMaximum.exceedsMaxBooking).toBe(true);
    expect(shortMaximum.costPaise).toBe(16_000);
    expect(estimateCharging(perHour).exceedsMaxBooking).toBe(false);
  });

  it('books whole slots: exactly 1 h stays 1 h, a minute more becomes 1 h 30 min', () => {
    const oneHour = {
      ...worked,
      batteryCapacityKwh: 10,
      startSocPct: 0,
      targetSocPct: 72,
      chargerPowerKw: 8,
      vehicleMaxKw: null,
      efficiency: 0.9,
    };
    expect(estimateCharging(oneHour).chargingMinutes).toBe(60); // 7.2 kWh / 0.9 / 8 kW
    expect(estimateCharging(oneHour).suggestedBookingMinutes).toBe(60);
    expect(estimateCharging({ ...oneHour, targetSocPct: 73 }).suggestedBookingMinutes).toBe(90);
  });

  it('refuses impossible input', () => {
    expect(() => estimateCharging({ ...worked, startSocPct: 80, targetSocPct: 80 })).toThrow(
      RangeError,
    );
    expect(() => estimateCharging({ ...worked, batteryCapacityKwh: 0 })).toThrow(
      /batteryCapacityKwh/,
    );
    expect(() => estimateCharging({ ...worked, efficiency: 0.4 })).toThrow(/efficiency/);
    expect(() => estimateCharging({ ...worked, unitPricePaise: -1 })).toThrow(/unitPricePaise/);
    expect(() => estimateCharging({ ...worked, unitPricePaise: 12.5 })).toThrow(/unitPricePaise/);
  });
});

describe('chargingEstimateInputSchema', () => {
  it('accepts the worked example and names the field of each problem', () => {
    expect(chargingEstimateInputSchema.safeParse(worked).success).toBe(true);
    const result = chargingEstimateInputSchema.safeParse({
      ...worked,
      startSocPct: 90,
      targetSocPct: 50,
      batteryCapacityKwh: 400,
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(paths).toContain('batteryCapacityKwh');
  });

  it('reports a target at or below the start on the target field', () => {
    const result = chargingEstimateInputSchema.safeParse({
      ...worked,
      startSocPct: 60,
      targetSocPct: 40,
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ['targetSocPct'],
        message: 'The target charge must be above the starting charge',
      }),
    ]);
  });
});
