import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';
import { healthRouter } from './modules/health/health.routes';

export interface AppDependencies {
  /** Resolves if the database answers. Injected so tests can simulate an outage. */
  pingDatabase?: () => Promise<unknown>;
}

/**
 * Builds the Express app without listening on a port, so tests can drive it with
 * Supertest. `server.ts` is the only place that calls `listen`.
 */
export function createApp({
  pingDatabase = () => prisma.$queryRaw`SELECT 1`,
}: AppDependencies = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  api.use(healthRouter(pingDatabase));
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
