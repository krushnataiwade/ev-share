import type { ImageMimeType } from '@ev-share/shared';
import sharp from 'sharp';
import { fieldError } from './errors';

/** Longest side of a stored photo. Larger uploads are scaled down; smaller ones are kept. */
export const IMAGE_MAX_SIDE = 1600;
/** Refuse decompression bombs: a 5 MB file can claim billions of pixels. 40 MP covers phones. */
const MAX_INPUT_PIXELS = 40_000_000;

const startsWith = (data: Buffer, bytes: number[], offset = 0) =>
  data.length >= offset + bytes.length && bytes.every((byte, i) => data[offset + i] === byte);

/**
 * The image type from the file's first bytes. The browser-supplied type and the file name are
 * not trusted (PROJECT_CONTEXT §14).
 */
export function sniffImageType(data: Buffer): ImageMimeType | null {
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  // RIFF....WEBP
  if (startsWith(data, [0x52, 0x49, 0x46, 0x46]) && startsWith(data, [0x57, 0x45, 0x42, 0x50], 8)) {
    return 'image/webp';
  }
  return null;
}

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

/**
 * Checks an upload and re-encodes it as WebP: rotated upright, at most {@link IMAGE_MAX_SIDE}
 * pixels on its longest side, and with all metadata removed. Phone photos carry GPS
 * coordinates in EXIF, which would reveal the exact location of a home charger (ADR-12).
 * Re-encoding also means only pixels we produced are ever served.
 */
export async function processImage(
  file: { originalname: string; buffer: Buffer },
  field = 'images',
) {
  const invalid = () =>
    fieldError(field, `"${file.originalname}" is not a JPEG, PNG or WebP photo.`);
  if (!ALLOWED_EXTENSIONS.test(file.originalname) || !sniffImageType(file.buffer)) throw invalid();

  try {
    const data = await sharp(file.buffer, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .rotate()
      .resize({
        width: IMAGE_MAX_SIDE,
        height: IMAGE_MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();
    return { data, contentType: 'image/webp', extension: 'webp' } as const;
  } catch {
    // Corrupt, truncated or oversized-in-pixels files all land here.
    throw invalid();
  }
}
