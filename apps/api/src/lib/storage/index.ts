import { env } from '../../config/env';
import { BlobStorage } from './BlobStorage';
import { LocalStorage } from './LocalStorage';
import type { StorageService } from './StorageService';

export type { StorageService } from './StorageService';
export { LOCAL_FILES_PATH, LocalStorage } from './LocalStorage';

/** Local disk in development; Vercel Blob when its token is set (production, ADR-15). */
export const localStorage = new LocalStorage(env.UPLOAD_DIR);
export const storage: StorageService = env.BLOB_READ_WRITE_TOKEN
  ? new BlobStorage(env.BLOB_READ_WRITE_TOKEN)
  : localStorage;
