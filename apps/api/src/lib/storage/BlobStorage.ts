import { del, put } from '@vercel/blob';
import type { StorageService } from './StorageService';

/**
 * Production storage (ADR-15): Vercel Blob, because serverless disks are wiped. Photos are
 * public (they are shown on listings) and never change, so they are cached for a year.
 */
export class BlobStorage implements StorageService {
  constructor(private readonly token: string) {}

  async save(key: string, data: Buffer, contentType: string): Promise<{ url: string }> {
    const { url } = await put(key, data, {
      access: 'public',
      contentType,
      token: this.token,
      addRandomSuffix: false,
      cacheControlMaxAge: 365 * 24 * 60 * 60,
    });
    return { url };
  }

  async delete(key: string): Promise<void> {
    await del(key, { token: this.token });
  }
}
