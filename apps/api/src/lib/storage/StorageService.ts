/**
 * Where uploaded files live (ADR-15). Local disk in development; a cloud store (Cloudinary)
 * replaces it before deployment, because hosting disks are wiped on every deploy.
 */
export interface StorageService {
  /** Stores `data` under `key` (server-generated, e.g. `chargers/<id>/<uuid>.webp`). */
  save(key: string, data: Buffer, contentType: string): Promise<{ url: string }>;
  /** Removes the file. Missing files are ignored, so deleting twice is safe. */
  delete(key: string): Promise<void>;
}
