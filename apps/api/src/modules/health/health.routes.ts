import type { HealthStatus } from '@ev-share/shared';
import { Router } from 'express';
import packageJson from '../../../package.json' with { type: 'json' };
import { serviceUnavailable } from '../../lib/errors';
import { sendOk, withTimeout } from '../../lib/http';

const DB_PING_TIMEOUT_MS = 2000;

/**
 * GET /health: reports whether the API is up and can reach PostgreSQL.
 * 200 when healthy; 503 (error envelope, status in `details`) when the database is down,
 * so uptime monitors see the failure.
 */
export function healthRouter(pingDatabase: () => Promise<unknown>): Router {
  const router = Router();

  router.get('/health', async (req, res) => {
    const version = packageJson.version;
    try {
      await withTimeout(pingDatabase(), DB_PING_TIMEOUT_MS, 'Database ping');
    } catch (err) {
      req.log.warn({ err }, 'Health check: database unreachable');
      const status: HealthStatus = { status: 'degraded', db: 'down', version };
      throw serviceUnavailable('The database is unreachable.', status);
    }
    const status: HealthStatus = { status: 'ok', db: 'up', version };
    sendOk(res, status);
  });

  return router;
}
