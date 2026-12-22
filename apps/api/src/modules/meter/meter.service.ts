import { randomUUID } from 'node:crypto';
import type { BookingDto, MeterKind } from '@ev-share/shared';
import type { Clock } from '../../lib/clock';
import { businessRule, notFound } from '../../lib/errors';
import { processImage } from '../../lib/images';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { storage } from '../../lib/storage';
import { getBooking } from '../bookings/bookings.service';
import type { Viewer } from '../chargers/chargers.service';
import type { MeterReader, MeterReading } from './meterReader';

export interface UploadedPhoto {
  originalname: string;
  buffer: Buffer;
}

const NOT_SET_UP: MeterReading = {
  valueKwh: null,
  note: 'Automatic reading is not set up. Type the number from the photo.',
};
const FAILED: MeterReading = {
  valueKwh: null,
  note: 'The AI could not read the photo just now. Type the number shown on the meter.',
};

/** The booking's driver or host, while checked in: the only time meter photos are taken. */
async function loadForMeter(bookingId: string, viewer: Viewer) {
  const row = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      status: true,
      userId: true,
      charger: { select: { hostId: true } },
      meterReadings: { select: { kind: true, storageKey: true } },
    },
  });
  const isParty = row && (row.userId === viewer.userId || row.charger.hostId === viewer.userId);
  if (!row || !isParty) throw notFound('Booking not found');
  if (row.status !== 'CHECKED_IN') {
    throw businessRule('Meter photos can be added only while the driver is checked in.');
  }
  return row;
}

const forget = (key: string) =>
  storage.delete(key).catch((err: unknown) => logger.warn({ err, key }, 'Could not delete file'));

/**
 * Stores a meter photo (start or end) and lets the AI read it. A new photo replaces the old
 * one. The AI's number is a suggestion until a person checks it (see correctReading).
 */
export async function addReading(
  bookingId: string,
  viewer: Viewer,
  kind: MeterKind,
  file: UploadedPhoto | undefined,
  reader: MeterReader | null,
  clock: Clock,
): Promise<BookingDto> {
  const row = await loadForMeter(bookingId, viewer);
  if (!file)
    throw businessRule('Choose a photo of the meter.', [
      { path: 'photo', message: 'Photo missing' },
    ]);
  if (kind === 'END' && !row.meterReadings.some((reading) => reading.kind === 'START')) {
    throw businessRule('Add the start reading first.', [
      { path: 'kind', message: 'Start reading missing' },
    ]);
  }

  // Re-encoded like listing photos: upright, smaller, and without EXIF (which holds GPS).
  const image = await processImage(file, 'photo');
  let reading = NOT_SET_UP;
  if (reader) {
    try {
      reading = await reader.read(image.data, image.contentType);
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Meter photo could not be read');
      reading = FAILED;
    }
  }

  const key = `meters/${bookingId}/${randomUUID()}.${image.extension}`;
  const { url } = await storage.save(key, image.data, image.contentType);
  const values = {
    valueKwh: reading.valueKwh,
    aiValueKwh: reading.valueKwh,
    aiNote: reading.note,
    readBy: 'AI' as const,
    photoUrl: url,
    storageKey: key,
    takenById: viewer.userId,
  };
  try {
    await prisma.meterReading.upsert({
      where: { bookingId_kind: { bookingId, kind } },
      create: { bookingId, kind, ...values },
      update: values,
    });
  } catch (error) {
    await forget(key);
    throw error;
  }
  const previous = row.meterReadings.find((reading) => reading.kind === kind);
  if (previous) await forget(previous.storageKey);
  return getBooking(bookingId, viewer, clock);
}

/** A person confirms the AI's number or types the right one. Only then does it count. */
export async function correctReading(
  bookingId: string,
  viewer: Viewer,
  kind: MeterKind,
  valueKwh: number,
  clock: Clock,
): Promise<BookingDto> {
  const row = await loadForMeter(bookingId, viewer);
  if (!row.meterReadings.some((reading) => reading.kind === kind)) {
    throw notFound('Add the meter photo first.');
  }
  await prisma.meterReading.update({
    where: { bookingId_kind: { bookingId, kind } },
    data: { valueKwh, readBy: 'PERSON' },
  });
  return getBooking(bookingId, viewer, clock);
}
