import type { VehicleDto } from '@ev-share/shared';
import type { createVehicleSchema, updateVehicleSchema } from '@ev-share/shared';
import type { z } from 'zod';
import type { Prisma, Vehicle } from '../../generated/prisma/client';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';

type Tx = Prisma.TransactionClient;

export function toVehicleDto(row: Vehicle): VehicleDto {
  return {
    id: row.id,
    nickname: row.nickname,
    make: row.make,
    model: row.model,
    registrationNumber: row.registrationNumber,
    batteryCapacityKwh: row.batteryCapacityKwh.toNumber(),
    maxAcKw: row.maxAcKw.toNumber(),
    maxDcKw: row.maxDcKw?.toNumber() ?? null,
    connectorTypes: row.connectorTypes,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const VEHICLE_NOT_FOUND = 'Vehicle not found';

/** Ownership check: someone else's vehicle is reported as not found (no existence leak). */
async function findOwned(db: Tx, userId: string, id: string): Promise<Vehicle> {
  const vehicle = await db.vehicle.findFirst({ where: { id, userId } });
  if (!vehicle) throw notFound(VEHICLE_NOT_FOUND);
  return vehicle;
}

function clearDefault(db: Tx, userId: string) {
  return db.vehicle.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
}

export async function listVehicles(userId: string): Promise<VehicleDto[]> {
  const rows = await prisma.vehicle.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  return rows.map(toVehicleDto);
}

/** The first vehicle becomes the default automatically. */
export async function createVehicle(
  userId: string,
  input: z.output<typeof createVehicleSchema>,
): Promise<VehicleDto> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.vehicle.count({ where: { userId } });
    // Whenever a user has vehicles, exactly one is the default: the first always is.
    const isDefault = existing === 0 || input.isDefault === true;
    if (isDefault) await clearDefault(tx, userId);
    const row = await tx.vehicle.create({
      data: {
        userId,
        nickname: input.nickname,
        make: input.make ?? null,
        model: input.model ?? null,
        registrationNumber: input.registrationNumber ?? null,
        batteryCapacityKwh: input.batteryCapacityKwh,
        maxAcKw: input.maxAcKw,
        maxDcKw: input.maxDcKw ?? null,
        connectorTypes: input.connectorTypes,
        isDefault,
      },
    });
    return toVehicleDto(row);
  });
}

export async function updateVehicle(
  userId: string,
  id: string,
  input: z.output<typeof updateVehicleSchema>,
): Promise<VehicleDto> {
  return prisma.$transaction(async (tx) => {
    await findOwned(tx, userId, id);
    // `isDefault: false` is ignored: the default moves only by choosing another vehicle.
    const { isDefault, ...fields } = input;
    if (isDefault === true) await clearDefault(tx, userId);
    const row = await tx.vehicle.update({
      where: { id },
      data: isDefault === true ? { ...fields, isDefault } : fields,
    });
    return toVehicleDto(row);
  });
}

/** Deleting the default vehicle promotes the oldest remaining one. */
export async function deleteVehicle(userId: string, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const vehicle = await findOwned(tx, userId, id);
    await tx.vehicle.delete({ where: { id } });
    if (vehicle.isDefault) {
      const next = await tx.vehicle.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
      if (next) await tx.vehicle.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
}
