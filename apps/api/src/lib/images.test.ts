import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { AppError } from './errors';
import { IMAGE_MAX_SIDE, processImage, sniffImageType } from './images';

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 20, g: 120, b: 110 } } });

describe('sniffImageType', () => {
  it('recognises JPEG, PNG and WebP by their first bytes', async () => {
    expect(sniffImageType(await solid(4, 4).jpeg().toBuffer())).toBe('image/jpeg');
    expect(sniffImageType(await solid(4, 4).png().toBuffer())).toBe('image/png');
    expect(sniffImageType(await solid(4, 4).webp().toBuffer())).toBe('image/webp');
  });

  it('rejects everything else, including GIF, SVG and short input', async () => {
    expect(sniffImageType(await solid(4, 4).gif().toBuffer())).toBeNull();
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageType(Buffer.from('RIFF0000WAVEfmt '))).toBeNull();
    expect(sniffImageType(Buffer.from([0xff, 0xd8]))).toBeNull();
  });
});

describe('processImage', () => {
  it('removes metadata such as the GPS position a phone writes into photos', async () => {
    const withGps = await solid(64, 48)
      .withExif({
        IFD0: { Make: 'PhoneCo', Model: 'Camera 1' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 33/1 3240/100' },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();

    const { data, contentType } = await processImage({ originalname: 'bay.jpg', buffer: withGps });
    const meta = await sharp(data).metadata();
    expect(contentType).toBe('image/webp');
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(data.includes(Buffer.from('PhoneCo'))).toBe(false);
  });

  it('turns photos upright and scales large ones down, never up', async () => {
    // Orientation 6: the camera was held sideways; the stored pixels are 300 × 200.
    const sideways = await solid(300, 200).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const upright = await sharp(
      (await processImage({ originalname: 'a.jpg', buffer: sideways })).data,
    ).metadata();
    expect([upright.width, upright.height]).toEqual([200, 300]);

    const huge = await solid(4000, 1000).png().toBuffer();
    const scaled = await sharp(
      (await processImage({ originalname: 'b.png', buffer: huge })).data,
    ).metadata();
    expect([scaled.width, scaled.height]).toEqual([IMAGE_MAX_SIDE, 400]);

    const small = await solid(120, 80).webp().toBuffer();
    const kept = await sharp(
      (await processImage({ originalname: 'c.webp', buffer: small })).data,
    ).metadata();
    expect([kept.width, kept.height]).toEqual([120, 80]);
  });

  it('rejects disguised, corrupt and wrongly named files', async () => {
    const png = await solid(8, 8).png().toBuffer();
    const cases = [
      { originalname: 'notes.jpg', buffer: Buffer.from('just some text, not a photo') },
      { originalname: 'logo.svg', buffer: png }, // real image, extension not allowed
      {
        originalname: 'cut.jpg',
        buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64)]),
      },
    ];
    for (const file of cases) {
      const error = await processImage(file).catch((err: unknown) => err);
      expect(error, file.originalname).toBeInstanceOf(AppError);
      expect((error as AppError).status).toBe(400);
      expect((error as AppError).details).toEqual([
        { path: 'images', message: `"${file.originalname}" is not a JPEG, PNG or WebP photo.` },
      ]);
    }
  });
});
