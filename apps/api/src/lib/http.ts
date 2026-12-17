import type { ApiSuccess, PageMeta } from '@ev-share/shared';
import type { Response } from 'express';

/** Sends a success envelope: `{ success: true, data, meta? }`. */
export function sendOk<T>(res: Response, data: T, status = 200, meta?: PageMeta): void {
  const body: ApiSuccess<T> = { success: true, data, ...(meta ? { meta } : {}) };
  res.status(status).json(body);
}

/** Rejects after `ms` milliseconds unless the promise settles first. */
export async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
