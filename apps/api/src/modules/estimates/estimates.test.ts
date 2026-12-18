import { ESTIMATE_DISCLAIMER } from '@ev-share/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';

const app = createApp();

describe('POST /estimates/charging', () => {
  it('returns the estimate with its assumptions and disclaimer, without signing in', async () => {
    const res = await request(app).post('/api/v1/estimates/charging').send({
      batteryCapacityKwh: 30,
      startSocPct: 20,
      targetSocPct: 80,
      chargerPowerKw: 7.4,
      vehicleMaxKw: 7.2,
      chargerType: 'AC',
      pricingModel: 'PER_KWH',
      unitPricePaise: 1500,
      efficiency: 0.9,
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      energyFromGridKwh: 20,
      chargingMinutes: 167,
      costPaise: 30_000,
      assumptions: { efficiency: 0.9, limitedBy: 'vehicle' },
      disclaimer: ESTIMATE_DISCLAIMER,
    });
  });

  it('answers 400 with field paths for impossible input', async () => {
    const res = await request(app).post('/api/v1/estimates/charging').send({
      batteryCapacityKwh: 30,
      startSocPct: 90,
      targetSocPct: 40,
      chargerPowerKw: 7.4,
      chargerType: 'AC',
      pricingModel: 'PER_HOUR',
      unitPricePaise: 8000,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { path: 'targetSocPct', message: 'The target charge must be above the starting charge' },
    ]);
  });
});
