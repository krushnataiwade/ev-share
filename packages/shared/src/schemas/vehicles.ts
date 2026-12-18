import { z } from 'zod';
import { CONNECTOR_TYPES, type ConnectorType } from '../constants/domain';
import { decimalNumber, oneDecimal, optionalText } from './common';

const vehicleFields = {
  nickname: z
    .string({ error: 'Give the vehicle a name' })
    .trim()
    .min(1, 'Give the vehicle a name')
    .max(50),
  make: optionalText(50),
  model: optionalText(50),
  batteryCapacityKwh: oneDecimal('battery capacity (kWh)', 1, 250),
  /** Two decimals so scooter chargers fit exactly (e.g. 580 W = 0.58 kW). */
  maxAcKw: decimalNumber('maximum AC power (kW)', 0.2, 50, 2),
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
