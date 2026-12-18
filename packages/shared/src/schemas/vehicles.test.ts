import { describe, expect, it } from 'vitest';
import { createVehicleSchema, updateVehicleSchema } from './vehicles';

const nexon = {
  nickname: 'Nexon EV',
  make: 'Tata',
  model: 'Nexon EV LR',
  batteryCapacityKwh: 40.5,
  maxAcKw: 7.2,
  maxDcKw: 50,
  connectorTypes: ['TYPE_2', 'CCS2'],
};

describe('createVehicleSchema', () => {
  it('accepts a realistic vehicle', () => {
    expect(createVehicleSchema.parse(nexon)).toMatchObject(nexon);
  });

  it('turns blank optional text into null and keeps omitted fields omitted', () => {
    expect(createVehicleSchema.parse({ ...nexon, make: '  ', model: null })).toMatchObject({
      make: null,
      model: null,
    });
    const update = updateVehicleSchema.parse({ nickname: 'Car' });
    expect('make' in update).toBe(false);
  });

  it('enforces the same ranges as the database check constraints', () => {
    expect(createVehicleSchema.safeParse({ ...nexon, batteryCapacityKwh: 0.5 }).success).toBe(
      false,
    );
    expect(createVehicleSchema.safeParse({ ...nexon, batteryCapacityKwh: 251 }).success).toBe(
      false,
    );
    expect(createVehicleSchema.safeParse({ ...nexon, maxAcKw: 0.19 }).success).toBe(false);
    expect(createVehicleSchema.safeParse({ ...nexon, maxDcKw: 401 }).success).toBe(false);
    expect(createVehicleSchema.safeParse({ ...nexon, maxDcKw: null }).success).toBe(true);
  });

  it('allows at most one decimal place (Decimal(x,1) columns)', () => {
    expect(createVehicleSchema.safeParse({ ...nexon, batteryCapacityKwh: 40.55 }).success).toBe(
      false,
    );
    expect(createVehicleSchema.safeParse({ ...nexon, maxAcKw: 3.3 }).success).toBe(true);
  });

  it('takes scooter chargers to the nearest 10 W (Decimal(5,2))', () => {
    expect(createVehicleSchema.safeParse({ ...nexon, maxAcKw: 0.58 }).success).toBe(true);
    expect(createVehicleSchema.safeParse({ ...nexon, maxAcKw: 0.585 }).success).toBe(false);
    expect(createVehicleSchema.safeParse({ ...nexon, maxAcKw: 0.1 }).success).toBe(false);
  });

  it('requires at least one connector, no duplicates and only known connector types', () => {
    expect(createVehicleSchema.safeParse({ ...nexon, connectorTypes: [] }).success).toBe(false);
    expect(
      createVehicleSchema.safeParse({ ...nexon, connectorTypes: ['CCS2', 'CCS2'] }).success,
    ).toBe(false);
    expect(createVehicleSchema.safeParse({ ...nexon, connectorTypes: ['TESLA'] }).success).toBe(
      false,
    );
  });
});

describe('updateVehicleSchema', () => {
  it('accepts a partial update and rejects an empty one', () => {
    expect(updateVehicleSchema.safeParse({ isDefault: true }).success).toBe(true);
    expect(updateVehicleSchema.safeParse({}).success).toBe(false);
  });
});
