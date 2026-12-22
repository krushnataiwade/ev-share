import type { MeterReadingDto, MeterSummaryDto, PricingModel } from '@ev-share/shared';
import type { Prisma } from '../../generated/prisma/client';

/** The meter columns a booking response needs. */
export const METER_SELECT = {
  kind: true,
  valueKwh: true,
  aiValueKwh: true,
  aiNote: true,
  readBy: true,
  photoUrl: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MeterReadingSelect;

type MeterRow = Prisma.MeterReadingGetPayload<{ select: typeof METER_SELECT }>;

const toReadingDto = (row: MeterRow): MeterReadingDto => ({
  valueKwh: row.valueKwh?.toNumber() ?? null,
  aiValueKwh: row.aiValueKwh?.toNumber() ?? null,
  aiNote: row.aiNote,
  readBy: row.readBy,
  photoUrl: row.photoUrl,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export interface MeterContext {
  pricingModel: PricingModel;
  /** Paise per hour or per kWh. */
  unitPrice: number;
  powerKw: number;
  startAt: Date;
  endAt: Date;
}

/**
 * Energy and amount from the two readings. They count only once a person has checked both
 * (readBy PERSON): the AI's number alone never sets a price.
 */
export function toMeterSummary(rows: MeterRow[], context: MeterContext): MeterSummaryDto {
  const startRow = rows.find((row) => row.kind === 'START');
  const endRow = rows.find((row) => row.kind === 'END');
  const summary: MeterSummaryDto = {
    start: startRow ? toReadingDto(startRow) : null,
    end: endRow ? toReadingDto(endRow) : null,
    energyKwh: null,
    amount: null,
    warning: null,
  };
  const { start, end } = summary;
  if (!start || !end || start.valueKwh === null || end.valueKwh === null) return summary;
  if (start.readBy !== 'PERSON' || end.readBy !== 'PERSON') {
    return { ...summary, warning: 'Check both readings to see the energy used.' };
  }

  const energy = Math.round((end.valueKwh - start.valueKwh) * 100) / 100;
  if (energy < 0) {
    return {
      ...summary,
      warning: 'The end reading is lower than the start reading. Check both numbers.',
    };
  }
  const hours = (context.endAt.getTime() - context.startAt.getTime()) / 3_600_000;
  const mostPossible = Math.round(context.powerKw * hours * 1.1 * 100) / 100 + 0.1;
  if (energy > mostPossible) {
    return {
      ...summary,
      energyKwh: energy,
      warning: `That is more than this charger can give in the booked time (about ${Math.round(context.powerKw * hours * 100) / 100} kWh). Check both numbers.`,
    };
  }
  return {
    ...summary,
    energyKwh: energy,
    amount: context.pricingModel === 'PER_KWH' ? Math.round(energy * context.unitPrice) : null,
  };
}
