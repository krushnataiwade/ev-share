import { env } from '../../config/env';
import { LocalStorage } from './LocalStorage';
import type { StorageService } from './StorageService';

export type { StorageService } from './StorageService';
export { LOCAL_FILES_PATH, LocalStorage } from './LocalStorage';

/** The app's storage. Cloudinary takes over here before deployment (ADR-15, Phase 11). */
export const localStorage = new LocalStorage(env.UPLOAD_DIR);
export const storage: StorageService = localStorage;
