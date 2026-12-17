import { randomUUID } from 'node:crypto';
import { type ChargerDto, MAX_CHARGER_IMAGES } from '@ev-share/shared';
import { businessRule, fieldError, notFound } from '../../lib/errors';
import { processImage } from '../../lib/images';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { storage } from '../../lib/storage';
import { toChargerDto } from './charger.mapper';
import { load, loadForOwner, type Viewer } from './chargers.service';

export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
}

const tooMany = () =>
  businessRule(`A charger can have at most ${MAX_CHARGER_IMAGES} photos. Remove one first.`, [
    { path: 'images', message: `At most ${MAX_CHARGER_IMAGES} photos` },
  ]);

/** Removes stored files; failures are logged, never thrown (the request already failed or succeeded). */
async function discard(keys: string[]) {
  await Promise.all(
    keys.map((key) =>
      storage
        .delete(key)
        .catch((err: unknown) => logger.warn({ err, key }, 'Could not delete file')),
    ),
  );
}

/**
 * Adds photos to a charger (its host only). Every file is checked and re-encoded before
 * anything is stored, so one bad file rejects the whole upload. The limit is checked again
 * under a row lock, so two uploads at once cannot exceed it.
 */
export async function addImages(
  id: string,
  viewer: Viewer,
  files: UploadedFile[],
): Promise<ChargerDto> {
  if (files.length === 0) throw fieldError('images', 'Choose at least one photo.');
  const row = await loadForOwner(id, viewer, { allowAdmin: false });
  if (row.images.length + files.length > MAX_CHARGER_IMAGES) throw tooMany();

  // One at a time: image decoding is memory-hungry.
  const processed = [];
  for (const file of files) processed.push(await processImage(file));

  const saved: { key: string; url: string }[] = [];
  try {
    for (const image of processed) {
      const key = `chargers/${id}/${randomUUID()}.${image.extension}`;
      const { url } = await storage.save(key, image.data, image.contentType);
      saved.push({ key, url });
    }
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Charger" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const existing = await tx.chargerImage.aggregate({
        where: { chargerId: id },
        _count: true,
        _max: { sortOrder: true },
      });
      if (existing._count + saved.length > MAX_CHARGER_IMAGES) throw tooMany();
      const start = (existing._max.sortOrder ?? -1) + 1;
      await tx.chargerImage.createMany({
        data: saved.map(({ key, url }, index) => ({
          chargerId: id,
          url,
          storageKey: key,
          sortOrder: start + index,
        })),
      });
    });
  } catch (error) {
    await discard(saved.map(({ key }) => key));
    throw error;
  }

  return toChargerDto((await load(id)) ?? row, { includePrivate: true });
}

/** Removes one photo. Admins may remove photos too (moderation). */
export async function removeImage(
  id: string,
  imageId: string,
  viewer: Viewer,
): Promise<ChargerDto> {
  const row = await loadForOwner(id, viewer, { allowAdmin: true });
  const image = await prisma.chargerImage.findFirst({ where: { id: imageId, chargerId: id } });
  if (!image) throw notFound('Photo not found');
  await prisma.chargerImage.delete({ where: { id: image.id } });
  await discard([image.storageKey]);
  return toChargerDto((await load(id)) ?? row, { includePrivate: true });
}
