import { z } from 'zod';
import { CONNECTOR_TYPES, type ConnectorType } from '../constants/domain';
import { optionalText } from './common';

/** One decimal place, matching the database columns (Decimal(x,1)). */
const oneDecimal = (label: string, min: number, max: number) =>
  z
    .number({ error: `Enter the ${label}` })
    .min(min, `${label[0]?.toUpperCase()}${label.slice(1)} must be at least ${min}`)
    .max(max, `${label[0]?.toUpperCase()}${label.slice(1)} must be at most ${max}`)
    .refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-9, {
      error: 'Use at most one decimal place',
    });

const vehicleFields = {
  nickname: z
    .string({ error: 'Give the vehicle a name' })
    .trim()
    .min(1, 'Give the vehicle a name')
    .max(50),
  make: optionalText(50),
  model: optionalText(50),
  batteryCapacityKwh: oneDecimal('battery capacity (kWh)', 1, 250),
  maxAcKw: oneDecimal('maximum AC power (kW)', 0.5, 50),
  maxDcKw: oneDecimal('maximum DC power (kW)', 1, 400).nullable().optional(),
  connectorTypes: z
    .array(z.enum(CONNECTOR_TYPES), { error: 'Choose at least one connector' })
    .min(1, 'Choose at least one connector')
    .refine((list) => new Set(list).size === list.length, { error: 'Connectors must be unique' }),
  isDefault: z.boolean().optional(),
};

export const createVehicleSchema = z.object(vehicleFields);
export type CreateVehicleInput = z.input<typeof createVehicleSchema>;

export const updateVehicleSchema = z
  .object(vehicleFields)
  .partial()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    error: 'Nothing to update',
  });
export type UpdateVehicleInput = z.input<typeof updateVehicleSchema>;

export interface VehicleDto {
  id: string;
  nickname: string;
  make: string | null;
  model: string | null;
  batteryCapacityKwh: number;
  maxAcKw: number;
  maxDcKw: number | null;
  connectorTypes: ConnectorType[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}
